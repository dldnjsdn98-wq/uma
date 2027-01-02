/**
 * 육성 세션 상태(TRN-01~06): **이벤트 소싱**. 인식 결과와 사용자 수정을 모두 기록(entry)으로 남기고,
 * 상태는 기록을 처음부터 다시 접어서(replay) 만든다. 그래서 인식이 늦거나 틀려도 기록을 고치면(거절·수정)
 * 언제든 같은 상태로 돌아온다.
 *
 * 규칙
 * - 모든 기록은 key를 가진다. 같은 key의 자동 기록이 다시 오면 **갱신**이다(표가 더 모인 인식 결과):
 *   처음 자리(순서)는 그대로 두고 내용만 바꾼다.
 * - `reject`는 key로 자동 기록을 무시한다(오인식). 다시 살리려면 `restore`.
 * - 힌트 Lv = 가장 최근의 절대값(스킬 화면에서 본 Lv·사용자 지정) + 그 뒤에 오른 단계 합.
 * - 이벤트 발생 체크는 기록 순서대로: 자동 인식은 켜고, 사용자 표시는 켜거나 끈다.
 * - OCR 원문은 기록에 그대로 두고, id 대조는 상태 계산 때 대조표(ctx)로 한다(데이터가 늦게 와도 다시 계산).
 *
 * 턴·스탯(오독 판정, 고친 칸)은 `turns.ts`가 맡는다.
 */
import {
  eventHints,
  matchEventTitle,
  matchHintSkill,
  type EventIndex,
  type EventMatch,
} from './catalog.ts';
import { eventKeyOfHint } from './events.ts';
import { compactLog, isAuto } from './log.ts';
import {
  EMPTY_DECK,
  type AcquiredState,
  type CurrentEvent,
  type EventRead,
  type FactorRead,
  type HintState,
  type SeenEvent,
  type ShownSkill,
  type TrainingContext,
  type TrainingDeck,
  type AptitudeEdits,
  type TrainingEntry,
  type TrainingState,
  type Unresolved,
} from './session-types.ts';
import { hasChoices, isChoiceText } from './choices.ts';
import { isMyEventId } from './my-events.ts';
import { cleanAptitudes } from './run-aptitudes.ts';
import { matchScenario } from './scenario.ts';
import { areSkillPlates, placeSkillLine, statusDiscounts, SURE_NAME } from './skill-line.ts';
import { parseHintText, parseMood, similarity, textKey } from './text.ts';
import { cleanEntries } from './race-entries.ts';
import { turnTracker } from './turns.ts';

/** 같은 힌트 결과를 다시 읽은 것으로 보는 간격(ms). 같은 턴·같은 스킬·같은 +n일 때만 */
export const HINT_REPEAT_MS = 30_000;
/**
 * 배운 뒤 이 시간(ms) 안에 적힌 살 수 있는 줄은 그 전 화면을 늦게 읽은 것으로 본다. 기록의 `at`은 화면을 본 때가 아니라
 * 적은 때다(D196)
 */
const LATE_LINE_MS = 5_000;

type EntryOf<K extends TrainingEntry['kind']> = Extract<TrainingEntry, { kind: K }>;

interface LastHint {
  delta: number;
  turn: number | null;
  at: number;
  /** 이 힌트 때문에 '확인 필요'가 붙었는지. 다시 읽어 또렷해지면 뗀다(D198) */
  raised: boolean;
  /** 이름이 조금 달라 확실하지 않았지만 후보는 이 스킬 하나였던 읽기의 이름 */
  near: string | null;
  /** 힌트를 준 이벤트(확실히 맞춘 것만). 다른 이벤트의 힌트는 다시 읽은 것이 아니다 */
  source: string | null;
}

/** 접는 중인 상태 가운데 종류별 함수가 같이 쓰는 것(나머지는 `replay` 안에) */
interface Replay {
  ctx: TrainingContext;
  /** 사용자가 고친 대조: 자동 기록 key → id(null = 대조 안 함) */
  eventAssign: Map<string, string | null>;
  hintAssign: Map<string, string | null>;
  deck: TrainingDeck;
  turns: ReturnType<typeof turnTracker>;
  hints: Map<string, HintState>;
  seen: Map<string, SeenEvent>;
  current: CurrentEvent | null;
  /** `current`를 읽은 때의 마지막 턴 */
  eventTurn: number | null;
  /** 이벤트 기록 key → 맞춘 이벤트, 어느 이벤트인지 확실한지 */
  reads: Map<string, { eventId: string; sure: boolean }>;
  /** 이벤트 기록 key → 그 결과 창에서 또렷이 읽은 힌트(힌트가 이벤트보다 먼저 적힐 수 있어 따로 모은다) */
  got: Map<string, Set<string>>;
  unresolved: Unresolved[];
  /** 이어서 읽고 있는 못 찾은 이벤트. 다른 이벤트를 읽으면 끝난다 */
  lost: { group: string; turn: number | null; at: number; titles: string[] } | null;
  acquired: Map<string, AcquiredState>;
  /**
   * 스킬마다 직전 자동 힌트. 같은 결과 창을 다시 읽은 힌트(OCR 원문이 조금 달라 key가 다름)를 한 번으로:
   * 스킬·+n·턴이 같고 가까우면 건너뜀
   */
  lastHints: Map<string, LastHint>;
  /** 스킬 화면에서 마지막으로 확실히 읽은 때와 그때 배운 상태였는지 */
  lines: Map<string, { at: number; acquired: boolean }>;
  /** 스킬 화면의 줄로 Lv을 정한 스킬. 비용으로 확인하지 못했고 다른 데서 받은 적도 없으면 false */
  rows: Map<string, boolean>;
  /** 스킬 화면에서 어느 스킬인지 정한 줄의 이름. 같은 이름을 못 맞춘 줄은 알릴 것이 없다(D211) */
  placed: Set<string>;
  /** 스킬 화면에서 확실히 읽은, 배우지 않은 줄 */
  shown: Map<string, ShownSkill>;
  /** 그때의 상태 할인(모르면 null) */
  discountAt: (at: number) => number | null;
}

/** 거절·복원: key별 마지막 사용자 판단 */
function rejectedKeys(log: readonly TrainingEntry[]): Set<string> {
  const rejected = new Set<string>();
  for (const e of log) {
    if (e.kind === 'reject') rejected.add(e.target);
    else if (e.kind === 'restore') rejected.delete(e.target);
  }
  return rejected;
}

/** 덱 합치기. fillOnly(자동 인식)면 빈 칸만 채운다: 못 읽은 빈 칸(null)은 지우지 않는다. 사용자의 null은 비운 것이다(D239) */
function mergeDeck(deck: TrainingDeck, d: Partial<TrainingDeck>, fillOnly: boolean): void {
  const put = <T>(cur: T | null, v: T | null | undefined) =>
    v === undefined ? cur : fillOnly ? (cur ?? v) : v;
  deck.scenario = put(deck.scenario, d.scenario);
  deck.trainee = put(deck.trainee, d.trainee);
  d.supports?.forEach((v, i) => {
    if (i < 6) deck.supports[i] = put(deck.supports[i] ?? null, v);
  });
  d.parents?.forEach((v, i) => {
    if (i < 2) deck.parents[i] = put(deck.parents[i] ?? null, v);
  });
}

/**
 * 덱은 먼저 접는다: 이벤트를 읽은 뒤에 덱을 불러와도(시작 화면을 못 읽음, 새 육성으로 넘어감) 같은 제목 가운데
 * 덱 카드의 이벤트로 맞춰야 한다
 */
function foldDeck(
  log: readonly TrainingEntry[],
  rejected: ReadonlySet<string>,
  scenarios: TrainingContext['scenarios'],
): TrainingDeck {
  const deck: TrainingDeck = {
    ...EMPTY_DECK,
    supports: [...EMPTY_DECK.supports],
    parents: [...EMPTY_DECK.parents],
  };
  let guess: string | null = null;
  for (const e of log) {
    if (e.kind === 'deck') {
      mergeDeck(deck, e.deck, false);
      // 사용자가 시나리오를 정하거나 비웠으면 그 앞의 짐작은 끝난 것이다(D422). 새 육성은 빈 덱 뒤에 짐작을 적는다
      if (e.deck.scenario !== undefined) guess = null;
    } else if (e.kind === 'scenario-guess') guess = e.scenario;
    else if (e.kind === 'deck-seen' && !rejected.has(e.key)) {
      const { scenario, ...seen } = e.deck;
      const id = scenario ? matchScenario(scenario, scenarios ?? [])?.id : undefined;
      mergeDeck(deck, id ? { ...seen, scenario: id } : seen, true);
    }
  }
  deck.scenario ??= guess;
  return deck;
}

/**
 * 이벤트 기록마다 읽은 것 → 이벤트 id별. 확실히 맞춘 기록에서 읽은 힌트만 모은다.
 * 사용자가 발생하지 않은 것으로 고친 이벤트는 뺀다(다시 켜면 돌아온다)
 */
function readsByEvent({ reads, got, seen }: Replay): Record<string, EventRead> {
  const out: Record<string, EventRead> = {};
  for (const [key, { eventId, sure }] of reads) {
    if (!seen.has(eventId)) continue;
    const x = (out[eventId] ??= { sure: false, got: [] });
    if (!sure) continue;
    x.sure = true;
    x.got = [...new Set([...x.got, ...(got.get(key) ?? [])])];
  }
  return out;
}

function hintOf(r: Replay, skillId: string): HintState {
  let h = r.hints.get(skillId);
  if (!h) {
    h = { skillId, hintLv: 0, sources: [], uncertain: false, manual: false };
    r.hints.set(skillId, h);
  }
  return h;
}

/**
 * 강조·놓침 판정에 쓸 만큼 뚜렷한 제목 대조 점수(TRN-11). 이보다 커야 한다: 한 제목이 다른 제목에 들어 있기만 해도
 * `similarity`가 0.85를 주는데, 그것만으로는 다른 이벤트일 수 있다
 */
const SURE_TITLE = 0.85;
/** 후보가 뚜렷한 하나로 좁혀졌는지 */
const isSure = (found: readonly EventMatch[]) => found.length === 1 && found[0]!.score > SURE_TITLE;

/**
 * 같은 제목이면 덱에 있는 카드의 이벤트가 먼저다. 대조표에는 제목으로 더한 덱 밖 카드도 있어(SR과 SSR의 제목이 같은 등)
 * 덱 카드가 후보에 있으면 덱 밖 서포트와 주인을 모르는 이벤트는 뺀다
 */
function preferDeck(
  found: readonly EventMatch[],
  events: EventIndex | null | undefined,
  deck: TrainingDeck,
): readonly EventMatch[] {
  const owner = (id: string) => events?.byId(id)?.owner;
  const inDeck = (id: string) => {
    const o = owner(id);
    return o?.kind === 'support' && deck.supports.includes(o.id);
  };
  if (!found.some((c) => inDeck(c.id))) return found;
  return found.filter((c) => {
    const kind = owner(c.id)?.kind;
    return kind !== 'shared' && (kind !== 'support' || inDeck(c.id));
  });
}

/** 같은 화면을 다시 읽은 것으로 보는 간격(ms). 패널로 제목을 덮었다 걷으면 새 기록으로 온다 */
const EVENT_REPEAT_MS = 120_000;

/** 방금 읽던 이벤트를 다시 읽은 것이면 그 이벤트 id(같은 턴, 같은 제목, 가까운 시각) */
function repeatedEvent(r: Replay, e: EntryOf<'event'>): string | null {
  const last = r.current;
  if (!last?.eventId || last.key === e.key || !last.title || !e.title) return null;
  const turn = r.turns.lastTurn();
  const same =
    turn != null &&
    turn === r.eventTurn &&
    e.at - last.at <= EVENT_REPEAT_MS &&
    similarity(textKey(e.title), textKey(last.title)) > SURE_TITLE;
  return same ? last.eventId : null;
}

/**
 * 덱에 없는 카드들의 같은 이벤트(제목·단계가 같음)는 후보 가운데 앞의 것 하나로만 본다. 육성에서는 한 번 나오는
 * 이벤트라, 다시 읽었다고 다른 카드의 것으로 넘어가면 효과가 바뀐다(D127)
 */
function oncePerTitle(r: Replay, cands: readonly EventMatch[]): EventMatch[] {
  const taken = new Set<string>();
  return cands.filter((c) => {
    const x = r.ctx.events!.byId(c.id)!;
    const { owner, event } = x;
    if (
      owner.kind !== 'shared' &&
      !(owner.kind === 'support' && !r.deck.supports.includes(owner.id))
    )
      return true;
    const key = `${event.step ?? ''}|${event.nameKo}`;
    return !taken.has(key) && !!taken.add(key);
  });
}

/** 제목 후보 → 공개 데이터 이벤트 id. 사용자가 고친 대조가 먼저 */
function eventIdOf(r: Replay, e: EntryOf<'event'>, cands: readonly EventMatch[]): string | null {
  if (r.eventAssign.has(e.key)) {
    const id = r.eventAssign.get(e.key)!;
    return id && isMyEventId(id) ? null : id;
  }
  const events = r.ctx.events;
  if (!events) return null;
  // 같은 제목(연속 이벤트 단계)이면 아직 안 본 가장 이른 단계, 같은 기록이 이미 본 것이면 그것
  const step = (id: string) => events.byId(id)!.event.step ?? 0;
  const again = repeatedEvent(r, e);
  if (again) return again;
  const once = oncePerTitle(r, cands);
  const pick =
    cands.find((c) => r.seen.get(c.id)?.key === e.key) ??
    [...once].sort((a, b) => step(a.id) - step(b.id)).find((c) => !r.seen.has(c.id)) ??
    once[0];
  return pick?.id ?? null;
}

/** 선택지 문구가 같다고 볼 비슷함 */
const SAME_CHOICE = 0.6;

/**
 * 제목을 못 읽었거나 어디에도 없는 제목인데, 사실은 읽던 이벤트가 그대로인지(D131). 패널을 옮기는 동안 제목이 빈 사건이나 패널
 * 글자를 제목으로 읽은 사건이 온다. 선택지가 읽던 이벤트와 맞으면 그 이벤트다. 선택지도 알아볼 수 없으면 제목이 빈 경우만
 * 그대로 둔다: 제목이나 선택지를 새로 읽었으면 다음 이벤트일 수 있다
 */
function isStillOn(r: Replay, e: EntryOf<'event'>): boolean {
  const last = r.current;
  if (!last || last.key === e.key || r.eventTurn !== r.turns.lastTurn()) return false;
  if (e.at - last.at > EVENT_REPEAT_MS) return false;
  const read = e.choices.filter(isChoiceText).map(textKey);
  if (!read.length) return !e.title;
  const known = (last.eventId && r.ctx.events?.byId(last.eventId)?.event.choices) || [];
  const mine = (last.myEventId && r.ctx.myEvents?.byId(last.myEventId)?.choices) || [];
  const labels = [...last.choices, ...known.map((c) => c.label), ...mine.map((c) => c.label)]
    .filter((x): x is string => !!x)
    .map(textKey);
  return read.some((c) => labels.some((l) => similarity(c, l) >= SAME_CHOICE));
}

/** 못 찾은 제목이 거의 같다고 볼 비슷함(여덟 글자에서 두 글자까지 잘못 읽음) */
const SAME_LOST = 0.75;

/** 못 찾은 이벤트의 묶음: 같은 턴에 이어서 읽은, 거의 같은 제목이면 앞의 것과 같다(D180) */
function lostGroup(r: Replay, key: string, title: string, at: number): string {
  const text = textKey(title);
  const turn = r.turns.lastTurn();
  const last = r.lost;
  if (
    last &&
    last.turn === turn &&
    // 턴을 모르면 가까운 시각만 같은 것으로 본다
    (turn !== null || at - last.at <= EVENT_REPEAT_MS) &&
    last.titles.some((t) => t === text || similarity(t, text) >= SAME_LOST)
  ) {
    last.at = at;
    last.titles.push(text);
    return last.group;
  }
  r.lost = { group: key, turn, at, titles: [text] };
  return key;
}

/** 읽은 선택지 가운데 이 이벤트의 문구가 있는지. 견줄 글자가 없으면 null */
function sameChoices(labels: readonly (string | null)[], choices: readonly string[]) {
  const own = labels.flatMap((l) => (l ? [textKey(l)] : []));
  const read = choices.filter(isChoiceText).map(textKey);
  if (!own.length || !read.length) return null;
  return read.some((c) => own.some((l) => similarity(c, l) >= SAME_CHOICE));
}

type MyMatch = ReturnType<NonNullable<TrainingContext['myEvents']>['match']>;

/** 제목으로 찾은 것: 데이터 → 내 기록 순. 새로 읽은 제목으로 못 찾으면 같은 화면에서 앞서 읽은 제목으로 찾는다(D210) */
function titleMatches(r: Replay, e: EntryOf<'event'>, choices: readonly string[]) {
  const { events, myEvents } = r.ctx;
  const where = { scenarioId: r.deck.scenario, trainee: r.deck.trainee };
  // 앞의 제목이 틀린 것이면 읽은 선택지가 그 이벤트의 것이 아니다. 견줄 글자가 없으면 그렇다고 본다
  const fits = (labels: readonly (string | null)[]) => sameChoices(labels, choices) ?? true;
  const fitsEvent = ({ id }: EventMatch) => {
    const { owner, event } = events!.byId(id)!;
    // 공통 이벤트는 육성마마다 문구가 달라 견줄 수 없다(D116)
    return owner.kind === 'common' || fits(event.choices.map((c) => c.label));
  };
  for (const title of [e.title, ...(e.earlier ?? [])]) {
    const now = title === e.title;
    const all = events ? preferDeck(matchEventTitle(events, title), events, r.deck) : [];
    const found = now ? all : all.filter(fitsEvent);
    const mine: MyMatch = found.length ? null : (myEvents?.match(title, where) ?? null);
    if (found.length || (mine && (now || fits(mine.event.choices.map((c) => c.label)))))
      return { title, found, mine };
  }
  // 마지막에 제목을 못 읽었어도 앞서 읽은 제목으로 주인을 찾을 수 있게 남긴다
  const title = e.title ?? e.earlier?.[0] ?? null;
  return { title, found: [] as readonly EventMatch[], mine: null as MyMatch };
}

/** 이벤트가 떴을 때의 체력과 의욕. 같은 이벤트를 다시 읽은 것이면 처음 읽은 값이 먼저다 */
function eventCondition(
  e: EntryOf<'event'>,
  before: CurrentEvent | null,
): Pick<CurrentEvent, 'energy' | 'mood'> {
  const energy = before?.energy ?? e.energy;
  const mood = before?.mood ?? parseMood(e.moodText);
  return { ...(energy != null ? { energy } : {}), ...(mood ? { mood } : {}) };
}

function applyEvent(r: Replay, entry: EntryOf<'event'>): void {
  // 자료에 없는 이벤트의 선택지가 모두 스킬 이름이면 결과 창의 이름판이다(D209)
  const plates = areSkillPlates(entry.choices.filter(isChoiceText), r.ctx.skills);
  const { title, found, mine } = titleMatches(r, entry, plates ? [] : entry.choices);
  // 스킬 이름과 같은 선택지 문구도 있다: 그 이벤트의 문구이면 그대로 둔다
  const isOwn = found.some((c) => {
    const labels = r.ctx.events!.byId(c.id)!.event.choices.map((x) => x.label);
    return sameChoices(labels, entry.choices);
  });
  const e = { ...entry, title, choices: plates && !isOwn ? [] : entry.choices };
  const eventId = eventIdOf(r, e, found);
  const sure = r.eventAssign.has(e.key) || isSure(found);
  // 데이터 → 내 기록 순. 사용자가 '대조 안 함'으로 고친 기록은 내 기록으로도 맞추지 않는다
  const saved = r.eventAssign.get(e.key);
  const myEventId = saved
    ? // 이 이벤트에서 저장한 기록(제목을 고쳐 저장했어도). 그 기록을 지웠으면 다시 못 찾은 이벤트다
      (r.ctx.myEvents?.byId(saved)?.id ?? null)
    : !eventId && !r.eventAssign.has(e.key)
      ? (mine?.event.id ?? null)
      : null;
  if (!found.length && !myEventId && !r.eventAssign.has(e.key) && isStillOn(r, e)) {
    const last = r.current!;
    last.at = e.at;
    Object.assign(last, eventCondition(e, last));
    // 이 사건의 결과 창에서 읽은 힌트도 읽던 이벤트의 것이다
    if (last.eventId) r.reads.set(e.key, { eventId: last.eventId, sure: !!last.sure });
    return;
  }
  const same = r.current?.key === e.key || (!!eventId && eventId === repeatedEvent(r, e));
  r.current = {
    key: e.key,
    eventId,
    title: e.title,
    choices: e.choices,
    at: e.at,
    ...(eventId && sure ? { sure } : {}),
    myEventId,
    // 같은 기록의 갱신이거나 같은 화면을 새 기록으로 다시 읽은 것이면 받아 둔 결과 문구는 이어 간다
    results: same ? (r.current?.results ?? []) : [],
    ...eventCondition(e, same ? r.current : null),
  };
  r.eventTurn = r.turns.lastTurn();
  if (eventId || myEventId) r.lost = null;
  if (eventId) {
    r.reads.set(e.key, { eventId, sure });
    if (!r.seen.has(eventId)) r.seen.set(eventId, { eventId, at: e.at, key: e.key });
  } else if (e.title && !myEventId)
    r.unresolved.push({
      key: e.key,
      kind: 'event',
      text: e.title,
      at: e.at,
      group: lostGroup(r, e.key, e.title, e.at),
      choices: hasChoices(e.choices),
      ...(e.earlier ? { earlier: e.earlier } : {}),
    });
}

/** 직전 자동 힌트를 다시 읽은 것인지 */
const isRepeat = (last: LastHint, now: LastHint): boolean =>
  !(last.source && now.source && last.source !== now.source) &&
  last.delta === now.delta &&
  last.turn === now.turn &&
  Math.abs(now.at - last.at) <= HINT_REPEAT_MS;

/** 훈련(`hint:n4`)과 인자 계승(`hint:inherit1:3`)에서 읽은 힌트의 key. 옛 기록의 다른 key는 이벤트의 것일 수 있다 */
const OUTSIDE_EVENT = /hint:(?:n|inherit)\d/;

/** 스킬 이름과 전혀 닮지 않은 글자는 배경을 읽은 것이다: 확인할 줄로 만들지 않는다(D335). 사전이 없으면 모른다 */
const mayBeSkill = (r: Replay, text: string): boolean => r.ctx.skills?.resembles?.(text) ?? true;

function applyHint(r: Replay, e: EntryOf<'hint'>): void {
  const from = eventKeyOfHint(e.key);
  // 이벤트가 아닌 곳(훈련, 인자 계승)에서 나온 힌트는 앞서 읽은 이벤트의 것이 아니다(D206)
  const cur = from || !OUTSIDE_EVENT.test(e.key) ? r.current : null;
  if (cur && e.text && !cur.results?.includes(e.text))
    cur.results = [...(cur.results ?? []), e.text];
  const parsed = parseHintText(e.text);
  const assigned = r.hintAssign.has(e.key);
  const match =
    !assigned && parsed && r.ctx.skills ? matchHintSkill(r.ctx.skills, parsed.name) : null;
  const skillId = assigned ? r.hintAssign.get(e.key)! : (match?.skill.id ?? null);
  if (!skillId) {
    if (e.text && (parsed || mayBeSkill(r, e.text)))
      r.unresolved.push({ key: e.key, kind: 'hint', text: e.text, at: e.at });
    return;
  }
  const read = from ? r.reads.get(from) : undefined;
  const source = read?.sure ? read.eventId : null;
  // 흐리게 읽었어도, 이 힌트가 나온 이벤트가 주는 스킬이면 맞게 읽은 것이다
  const event = source ? r.ctx.events?.byId(source)?.event : undefined;
  const given = !!event && eventHints(event).some((h) => h.skillId === skillId);
  const unsure = !!match && !given && (match.ambiguous || match.score < SURE_NAME);
  // 같은 줄을 다시 읽은 것이어도 이번에 또렷하면 근거로 남긴다(처음에 흐리게 읽혔을 수 있다)
  if (from && !unsure) r.got.set(from, (r.got.get(from) ?? new Set()).add(skillId));
  const delta = parsed?.delta ?? 1;
  const h = hintOf(r, skillId);
  if (!assigned) {
    const now: LastHint = {
      delta,
      turn: r.turns.lastTurn(),
      at: e.at,
      raised: unsure && !h.uncertain,
      near: unsure && !match!.ambiguous ? textKey(parsed!.name) : null,
      source,
    };
    const last = r.lastHints.get(skillId);
    if (last && isRepeat(last, now)) {
      // 같은 힌트를 다시 읽었다. 이번에 또렷하거나, 다르게 읽은 두 글자가 모두 이 스킬에 가장 가까우면 맞다
      // (똑같이 읽은 글자는 새 근거가 아니다)
      const agree = !!now.near && !!last.near && now.near !== last.near;
      if (last.raised && (!unsure || agree)) {
        h.uncertain = false;
        last.raised = false;
      }
      last.at = e.at;
      last.near ??= now.near;
      last.source ??= source;
      return;
    }
    r.lastHints.set(skillId, now);
  }
  // 스킬 화면의 줄 말고도 받은 힌트다
  if (r.rows.has(skillId)) r.rows.set(skillId, true);
  h.hintLv = Math.min(5, h.hintLv + delta);
  h.uncertain ||= unsure;
  if (cur?.eventId && !h.sources.includes(cur.eventId)) h.sources.push(cur.eventId);
}

/** 스킬 화면에서 본 줄: 획득 여부와 힌트 Lv(절대값) */
function applySkillSeen(r: Replay, e: EntryOf<'skill-seen'>): void {
  r.lastHints.clear();
  if (!e.name || (!e.acquired && e.hintLv == null && e.cost == null)) return;
  const assigned = r.hintAssign.get(e.key);
  // 사용자가 스킬이 아니라고 한 줄
  if (assigned === null) return;
  const { skills, tiers } = r.ctx;
  const read = { name: e.name, hintLv: e.hintLv, cost: e.cost, acquired: e.acquired };
  const found = skills && placeSkillLine(read, skills, tiers, r.discountAt(e.at));
  const line = assigned
    ? { id: assigned, sure: true, ambiguous: false, hintLv: e.hintLv, forSale: false }
    : found && { ...found, id: found.skill.id };
  if (line && (e.acquired ? !line.ambiguous : line.forSale)) {
    const { id } = line;
    // 같은 줄의 기록은 처음 자리에서 내용만 바뀐다: 순서가 아니라 읽은 때로 뒤의 것을 가린다
    const before = r.lines.get(id);
    // 살 수 있는 줄은 배운 때보다 확실히 뒤여야 이긴다
    const late = (a: boolean) => (a ? 0 : LATE_LINE_MS);
    if (!before || e.at - late(!!e.acquired) >= before.at - late(before.acquired)) {
      r.lines.set(id, { at: e.at, acquired: !!e.acquired });
      if (!r.acquired.get(id)?.manual) {
        if (e.acquired) r.acquired.set(id, { acquired: true, manual: false });
        // 고르기만 했다가 취소했다
        else r.acquired.delete(id);
      }
    }
  }
  if (e.hintLv == null && line?.hintLv == null) return;
  if (!line) {
    if (!mayBeSkill(r, e.name)) return;
    const group = textKey(e.name);
    r.unresolved.push({ key: e.key, kind: 'skill-seen', text: e.name, at: e.at, group });
    return;
  }
  if (!assigned) r.placed.add(textKey(e.name));
  const { id, sure } = line;
  const hintLv = Math.min(5, Math.max(0, line.hintLv!));
  const known = r.hints.get(id);
  // 비용으로만 안 Lv은 이미 아는 Lv을 덮지 않는다
  if (e.hintLv == null && known && known.hintLv > 0) return;
  // 사용자가 정했거나 스킬 화면에서 또렷이 읽은 힌트는 흐린 읽기로 되돌리지 않는다(D208).
  // 이벤트 결과로만 센 힌트는 놓친 것이 있을 수 있어, Lv이 다르면 읽은 값을 쓰고 확인을 받는다
  // 사용자가 0으로 지운 것도 정한 것이다(D246)
  if (!sure && known && !known.uncertain) {
    if (known.manual) return;
    if (known.hintLv > 0 && (r.rows.has(id) || known.hintLv === hintLv)) return;
  }
  // 앞서 비용 없이 ○로 읽은 줄이 사실은 ◎였다: 그 힌트는 없던 것이다
  if (sure && found?.instead && r.rows.get(found.instead) === false) {
    r.hints.delete(found.instead);
    r.rows.delete(found.instead);
    r.shown.delete(found.instead);
  }
  const h = hintOf(r, id);
  h.hintLv = hintLv;
  h.uncertain = !sure;
  if (sure && !e.acquired && e.at >= (r.shown.get(id)?.at ?? 0))
    r.shown.set(id, { hintLv, cost: e.cost, at: e.at });
  if (!sure && !known) r.rows.set(id, false);
  // 사용자가 골랐거나, 비용으로 확인했거나, 다른 데서도 받은 힌트이면 이름만으로 정한 것이 아니다
  if (sure) {
    const elsewhere = !!known && !r.rows.has(id);
    r.rows.set(id, !!assigned || e.cost != null || r.rows.get(id) === true || elsewhere);
  }
}

/** 사용자 지정 Lv */
function setHint(r: Replay, e: EntryOf<'set-hint'>): void {
  const h = hintOf(r, e.skillId);
  r.rows.set(e.skillId, true);
  h.hintLv = Math.min(5, Math.max(0, Math.round(e.hintLv)));
  h.manual = true;
  h.uncertain = false;
  // 0으로 내리면 잘못 읽은 힌트다: 이벤트 결과의 근거로도 쓰지 않는다
  if (h.hintLv > 0) return;
  for (const got of r.got.values()) got.delete(e.skillId);
  r.shown.delete(e.skillId);
}

/** 기록 → 상태(처음부터 다시 접기) */
export function replay(
  entries: readonly TrainingEntry[],
  ctx: TrainingContext = {},
): TrainingState {
  const log = compactLog(entries);
  const rejected = rejectedKeys(log);
  const reassigned = new Set(log.flatMap((e) => (e.kind === 'assign-hint' ? [e.target] : [])));
  const r: Replay = {
    ctx,
    eventAssign: new Map(),
    hintAssign: new Map(),
    deck: foldDeck(log, rejected, ctx.scenarios),
    turns: turnTracker(),
    hints: new Map(),
    seen: new Map(),
    current: null,
    eventTurn: null,
    reads: new Map(),
    got: new Map(),
    unresolved: [],
    lost: null,
    acquired: new Map(),
    lastHints: new Map(),
    lines: new Map(),
    rows: new Map(),
    placed: new Set(),
    shown: new Map(),
    // 사용자가 무시했거나 다른 스킬이라고 한 줄은 근거가 아니다
    discountAt: statusDiscounts(
      log.filter((e) => !rejected.has(e.key) && !reassigned.has(e.key)),
      ctx.skills,
      ctx.tiers,
    ),
  };
  for (const e of log) {
    if (e.kind === 'assign-event') r.eventAssign.set(e.target, e.eventId);
    if (e.kind === 'assign-hint') r.hintAssign.set(e.target, e.skillId);
  }
  const factors = new Map<string, FactorRead & { key: string }>();
  const parentLinks: TrainingState['parentLinks'] = [null, null];
  const menus: TrainingState['menus'] = {};
  let planned: TrainingState['planned'] = [];
  let raceEntries: TrainingState['entries'] = [];
  let aptitudes: { trainee: string | null; edits: AptitudeEdits } | null = null;
  let purpose: TrainingState['purpose'] = null;
  let ended = false;
  let startSeen = false;

  for (const e of log) {
    if (isAuto(e) && rejected.has(e.key)) continue;
    switch (e.kind) {
      case 'deck-seen':
        // 턴을 읽은 뒤에 본 시작 화면은 다음 육성의 것이다
        if (!e.fromEvent) startSeen ||= r.turns.lastTurn() === null;
        break;
      case 'hud':
        r.turns.hud(e);
        break;
      case 'set-turn':
        r.turns.edit(e);
        break;
      case 'event':
        applyEvent(r, e);
        break;
      case 'mark-event':
        if (e.seen) r.seen.set(e.eventId, { eventId: e.eventId, at: e.at, key: null });
        else r.seen.delete(e.eventId);
        break;
      case 'hint':
        applyHint(r, e);
        break;
      case 'skill-seen':
        applySkillSeen(r, e);
        break;
      case 'set-hint':
        setHint(r, e);
        break;
      case 'set-acquired':
        if (e.acquired == null) r.acquired.delete(e.skillId);
        else r.acquired.set(e.skillId, { acquired: e.acquired, manual: true });
        break;
      case 'link-parent':
        if (e.slot === 0 || e.slot === 1) parentLinks[e.slot] = e.individualId;
        break;
      case 'plan-choices':
        planned = e.choices;
        break;
      case 'aptitudes':
        aptitudes = { trainee: e.trainee, edits: cleanAptitudes(e.aptitudes) };
        break;
      case 'race-entries':
        raceEntries = cleanEntries(e.entries);
        break;
      case 'set-purpose':
        purpose = e.purpose === 'main' || e.purpose === 'factor' ? e.purpose : null;
        break;
      case 'factor':
        factors.set(e.key, {
          key: e.key,
          name: e.name,
          stars: e.stars,
          color: e.color,
          conflict: e.conflict,
          ...(e.own && { own: e.own }),
          ...(e.line != null && { line: e.line }),
        });
        break;
      case 'menu':
        menus[e.turn] = e.reads;
        break;
      case 'end':
        ended = true;
        break;
      case 'reopen':
        ended = false;
        break;
      default:
        break;
    }
  }

  return {
    deck: r.deck,
    turns: r.turns.list(),
    menus,
    hints: Object.fromEntries([...r.hints].filter(([, h]) => h.hintLv > 0)),
    seen: Object.fromEntries(r.seen),
    current: r.current,
    factors: [...factors.values()],
    unresolved: r.unresolved.filter(
      (u) => !rejected.has(u.key) && !(u.kind === 'skill-seen' && r.placed.has(textKey(u.text))),
    ),
    rejected: [...rejected],
    ended,
    acquired: Object.fromEntries(r.acquired),
    parentLinks,
    reads: readsByEvent(r),
    planned,
    entries: raceEntries,
    aptitudes: aptitudes && aptitudes.trainee === r.deck.trainee ? aptitudes.edits : {},
    purpose,
    ...(r.shown.size ? { shown: Object.fromEntries(r.shown) } : {}),
    ...(startSeen ? { startSeen } : {}),
  };
}
