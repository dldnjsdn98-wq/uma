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
import { matchEventTitle, matchHintSkill, type EventIndex, type EventMatch } from './catalog.ts';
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
  type SpentAsk,
  type TrainingContext,
  type TrainingDeck,
  type TrainingEntry,
  type TrainingState,
  type Unresolved,
} from './session-types.ts';
import { isChoiceText } from './choices.ts';
import { isMyEventId } from './my-events.ts';
import { matchScenario } from './scenario.ts';
import { explainSpent } from './spent.ts';
import { parseHintText, similarity, textKey } from './text.ts';
import { turnTracker } from './turns.ts';

/** 같은 힌트 결과를 다시 읽은 것으로 보는 간격(ms). 같은 턴·같은 스킬·같은 +n일 때만 */
export const HINT_REPEAT_MS = 30_000;

type EntryOf<K extends TrainingEntry['kind']> = Extract<TrainingEntry, { kind: K }>;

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
  /** 스킬 화면에서 읽은 줄(기록 순): 쓴 Pt로 짐작한 것보다 뒤에 읽은 것이 이긴다(D188) */
  lines: { seq: number; skillId: string; acquired: boolean }[];
  /** 획득을 직접 정한 마지막 기록의 순번 */
  manualAt: Map<string, number>;
  /**
   * 직전 자동 힌트. 같은 결과 창을 두 번 읽은 힌트(OCR 원문이 조금 달라 key가 다름)를 한 번으로:
   * 스킬·+n·턴이 같고 가까우면 건너뜀
   */
  lastHint: { skillId: string; delta: number; turn: number | null; at: number } | null;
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

/** 덱 합치기. fillOnly(자동 인식)면 빈 칸만 채운다 */
function mergeDeck(deck: TrainingDeck, d: Partial<TrainingDeck>, fillOnly: boolean): void {
  const put = <T>(cur: T | null, v: T | null | undefined) =>
    v === undefined ? cur : fillOnly && cur != null ? cur : (v ?? cur);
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
  for (const e of log) {
    if (e.kind === 'deck') mergeDeck(deck, e.deck, false);
    else if (e.kind === 'deck-seen' && !rejected.has(e.key)) {
      const { scenario, ...seen } = e.deck;
      const id = scenario ? matchScenario(scenario, scenarios ?? [])?.id : undefined;
      mergeDeck(deck, id ? { ...seen, scenario: id } : seen, true);
    }
  }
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

function applyEvent(r: Replay, e: EntryOf<'event'>): void {
  const found = r.ctx.events
    ? preferDeck(matchEventTitle(r.ctx.events, e.title), r.ctx.events, r.deck)
    : [];
  const eventId = eventIdOf(r, e, found);
  const sure = r.eventAssign.has(e.key) || isSure(found);
  // 데이터 → 내 기록 순. 사용자가 '대조 안 함'으로 고친 기록은 내 기록으로도 맞추지 않는다
  const saved = r.eventAssign.get(e.key);
  const myEventId = saved
    ? // 이 이벤트에서 저장한 기록(제목을 고쳐 저장했어도). 그 기록을 지웠으면 다시 못 찾은 이벤트다
      (r.ctx.myEvents?.byId(saved)?.id ?? null)
    : !eventId && !r.eventAssign.has(e.key) && r.ctx.myEvents
      ? (r.ctx.myEvents.match(e.title, { scenarioId: r.deck.scenario, trainee: r.deck.trainee })
          ?.event.id ?? null)
      : null;
  if (!found.length && !myEventId && !r.eventAssign.has(e.key) && isStillOn(r, e)) {
    const last = r.current!;
    last.at = e.at;
    // 이 사건의 결과 창에서 읽은 힌트도 읽던 이벤트의 것이다
    if (last.eventId) r.reads.set(e.key, { eventId: last.eventId, sure: !!last.sure });
    return;
  }
  r.current = {
    key: e.key,
    eventId,
    title: e.title,
    choices: e.choices,
    at: e.at,
    ...(eventId && sure ? { sure } : {}),
    myEventId,
    // 같은 기록의 갱신이면 받아 둔 결과 문구는 이어 간다
    results: r.current?.key === e.key ? (r.current.results ?? []) : [],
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
    });
}

/** 직전 자동 힌트를 다시 읽은 것인지 */
const isRepeat = (last: Replay['lastHint'], now: NonNullable<Replay['lastHint']>): boolean =>
  !!last &&
  last.skillId === now.skillId &&
  last.delta === now.delta &&
  last.turn === now.turn &&
  Math.abs(now.at - last.at) <= HINT_REPEAT_MS;

function applyHint(r: Replay, e: EntryOf<'hint'>): void {
  const cur = r.current;
  if (cur && e.text && !cur.results?.includes(e.text))
    cur.results = [...(cur.results ?? []), e.text];
  const parsed = parseHintText(e.text);
  const assigned = r.hintAssign.has(e.key);
  const match =
    !assigned && parsed && r.ctx.skills ? matchHintSkill(r.ctx.skills, parsed.name) : null;
  const skillId = assigned ? r.hintAssign.get(e.key)! : (match?.skill.id ?? null);
  if (!skillId) {
    if (e.text) r.unresolved.push({ key: e.key, kind: 'hint', text: e.text, at: e.at });
    return;
  }
  const unsure = !!match && (match.ambiguous || match.score < 0.85);
  // 같은 줄을 다시 읽은 것이어도 이번에 또렷하면 근거로 남긴다(처음에 흐리게 읽혔을 수 있다)
  const from = eventKeyOfHint(e.key);
  if (from && !unsure) r.got.set(from, (r.got.get(from) ?? new Set()).add(skillId));
  const delta = parsed?.delta ?? 1;
  if (!assigned) {
    const last = r.lastHint;
    r.lastHint = { skillId, delta, turn: r.turns.lastTurn(), at: e.at };
    if (isRepeat(last, r.lastHint)) return;
  }
  const h = hintOf(r, skillId);
  h.hintLv = Math.min(5, h.hintLv + delta);
  h.uncertain ||= unsure;
  if (cur?.eventId && !h.sources.includes(cur.eventId)) h.sources.push(cur.eventId);
}

/** 스킬 화면에서 본 줄: 획득 여부와 힌트 Lv(절대값) */
function applySkillSeen(r: Replay, e: EntryOf<'skill-seen'>): void {
  r.lastHint = null;
  if (!e.name || (e.acquired == null && e.hintLv == null)) return;
  const m = r.ctx.skills?.match(e.name);
  if (m && !m.ambiguous && (e.acquired || e.cost != null))
    r.lines.push({ seq: e.seq, skillId: m.skill.id, acquired: !!e.acquired });
  if (e.acquired != null && m && !m.ambiguous && !r.acquired.get(m.skill.id)?.manual)
    r.acquired.set(m.skill.id, { acquired: e.acquired, manual: false });
  if (e.hintLv == null) return;
  if (!m) {
    r.unresolved.push({ key: e.key, kind: 'skill-seen', text: e.name, at: e.at });
    return;
  }
  const h = hintOf(r, m.skill.id);
  h.hintLv = Math.min(5, Math.max(0, e.hintLv));
  h.uncertain = m.ambiguous || m.score < 0.85;
}

/** 쓴 Pt로 배운 스킬을 가린다(D188). 뒤에 읽거나 고친 것까지 알아야 하므로 마지막에 한다. 돌려주는 것: 골라야 하는 것 */
function applySpent(r: Replay, spent: readonly EntryOf<'spent'>[]): SpentAsk[] {
  const { skills, tiers } = r.ctx;
  if (!skills) return [];
  const asks: SpentAsk[] = [];
  for (const e of spent) {
    const found = explainSpent(
      {
        ...e,
        later(id) {
          const line = r.lines.find((x) => x.skillId === id && x.seq > e.seq);
          return line ? (line.acquired ? 'acquired' : 'cost') : null;
        },
        manual(id) {
          const a = r.acquired.get(id);
          return a?.manual
            ? { acquired: a.acquired, after: (r.manualAt.get(id) ?? 0) > e.seq }
            : null;
        },
      },
      { skills, tiers, hints: r.hints },
    );
    if (!found) continue;
    if ('ask' in found) asks.push(found.ask);
    else
      for (const id of found.learned)
        if (!r.acquired.has(id))
          r.acquired.set(id, { acquired: true, manual: false, inferred: true });
  }
  return asks;
}

/** 사용자 지정 Lv */
function setHint(r: Replay, e: EntryOf<'set-hint'>): void {
  const h = hintOf(r, e.skillId);
  h.hintLv = Math.min(5, Math.max(0, Math.round(e.hintLv)));
  h.manual = true;
  h.uncertain = false;
  // 0으로 내리면 잘못 읽은 힌트다: 이벤트 결과의 근거로도 쓰지 않는다
  if (h.hintLv === 0) for (const got of r.got.values()) got.delete(e.skillId);
}

/** 기록 → 상태(처음부터 다시 접기) */
export function replay(
  entries: readonly TrainingEntry[],
  ctx: TrainingContext = {},
): TrainingState {
  const log = compactLog(entries);
  const rejected = rejectedKeys(log);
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
    lines: [],
    manualAt: new Map(),
    lastHint: null,
  };
  for (const e of log) {
    if (e.kind === 'assign-event') r.eventAssign.set(e.target, e.eventId);
    if (e.kind === 'assign-hint') r.hintAssign.set(e.target, e.skillId);
  }
  const factors = new Map<string, FactorRead & { key: string }>();
  const parentLinks: TrainingState['parentLinks'] = [null, null];
  const menus: TrainingState['menus'] = {};
  let planned: TrainingState['planned'] = [];
  const spent: EntryOf<'spent'>[] = [];
  let ended = false;

  for (const e of log) {
    if (isAuto(e) && rejected.has(e.key)) continue;
    switch (e.kind) {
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
        r.manualAt.set(e.skillId, e.seq);
        break;
      case 'spent':
        spent.push(e);
        break;
      case 'link-parent':
        if (e.slot === 0 || e.slot === 1) parentLinks[e.slot] = e.individualId;
        break;
      case 'plan-choices':
        planned = e.choices;
        break;
      case 'factor':
        factors.set(e.key, {
          key: e.key,
          name: e.name,
          stars: e.stars,
          color: e.color,
          conflict: e.conflict,
        });
        break;
      case 'menu':
        menus[e.turn] = e.reads;
        break;
      case 'end':
        ended = true;
        break;
      default:
        break;
    }
  }

  const spentAsks = applySpent(r, spent);
  return {
    deck: r.deck,
    turns: r.turns.list(),
    menus,
    hints: Object.fromEntries([...r.hints].filter(([, h]) => h.hintLv > 0)),
    seen: Object.fromEntries(r.seen),
    current: r.current,
    factors: [...factors.values()],
    unresolved: r.unresolved.filter((u) => !rejected.has(u.key)),
    rejected: [...rejected],
    ended,
    acquired: Object.fromEntries(r.acquired),
    spentAsks,
    parentLinks,
    reads: readsByEvent(r),
    planned,
  };
}
