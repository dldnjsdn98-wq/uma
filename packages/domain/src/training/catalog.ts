/**
 * 육성 이벤트·스킬 대조표(TRN-03·04). 이벤트 데이터(T01b, `TrainingEventsFile`)와 스킬 목록으로 만들고,
 * OCR 원문(이벤트 제목·힌트 스킬 이름)을 id로 바꾼다. 순수 함수(데이터는 부르는 쪽이 읽어 넘긴다).
 */
import type {
  EventChoice,
  EventReward,
  ScenarioEvent,
  TrainingEvent,
  TrainingEventsCommonFile,
  TrainingEventsFile,
  TrainingEventTitle,
} from '@uma/schema/data';
import { choiceResults } from '../event-chain/index.ts';
import { gradeSymbolCandidates, hangulKey, similarity, textKey } from './text.ts';

/** 이벤트 소유자: 서포트(덱 칸 번호와 id), 육성마, 공통, 시나리오, 여러 카드에 같은 이벤트가 있어 어느 카드인지 모름 */
export type EventOwner =
  | { kind: 'support'; id: string; slot: number }
  | { kind: 'chara'; id: string }
  | { kind: 'common' }
  | { kind: 'scenario'; id: string }
  | { kind: 'shared' };

export interface IndexedEvent {
  event: TrainingEvent;
  owner: EventOwner;
  key: string;
}

export interface EventIndex {
  readonly all: readonly IndexedEvent[];
  byId(id: string): IndexedEvent | undefined;
  /** 소유자별(서포트는 덱 칸 순, 그다음 육성마·공통) */
  readonly owners: readonly { owner: EventOwner; events: readonly IndexedEvent[] }[];
}

export interface DeckEventFiles {
  /** 덱 칸 순서(6칸). 자료 없는 카드는 null */
  supports: readonly ({ id: string; file: TrainingEventsFile | null } | null)[];
  chara?: { id: string; file: TrainingEventsFile | null } | null;
  common?: TrainingEventsCommonFile | null;
  /** 시나리오 이벤트(`scenarioEventsOf`). 대조에만 쓰고 소유자별 목록에는 넣지 않는다: 여러 번 나오는 것이 있다 */
  scenario?: readonly ScenarioEvent[];
  /** 어느 카드의 것인지 모르는 이벤트(`distinctEvents`). 대조에만 쓰고 소유자별 목록(남은 이벤트)에는 넣지 않는다 */
  shared?: readonly TrainingEvent[];
}

/**
 * 여러 카드에 있는 같은 제목의 이벤트를 내용(제목·단계·조건·선택지와 결과)이 같은 것끼리 하나로 줄인다.
 * 많은 카드에 있는 내용이 먼저다
 */
export function distinctEvents(events: readonly TrainingEvent[]): TrainingEvent[] {
  const groups = new Map<string, { event: TrainingEvent; count: number }>();
  for (const event of events) {
    const { nameKo, step, condition, choices } = event;
    const key = JSON.stringify([nameKo, step, condition, choices]);
    const g = groups.get(key);
    if (g) g.count++;
    else groups.set(key, { event, count: 1 });
  }
  return [...groups.values()].sort((a, b) => b.count - a.count).map((g) => g.event);
}

/** 여러 카드에 있는데 카드마다 결과가 다른 이벤트인지. 어느 카드인지 모르므로 보이는 결과가 확실하지 않다(D127) */
export const variesByCard = (index: EventIndex, x: IndexedEvent): boolean =>
  x.owner.kind === 'shared' &&
  index.all.some(
    (o) =>
      o !== x &&
      o.owner.kind === 'shared' &&
      o.event.nameKo === x.event.nameKo &&
      o.event.step === x.event.step,
  );

/** 지금 시나리오의 이벤트. 시나리오를 모르면(id = null) 모두 */
export const scenarioEventsOf = (
  items: readonly ScenarioEvent[],
  id: string | null,
): ScenarioEvent[] => items.filter((e) => id === null || e.scenarioId === id);

/** 덱 이벤트 대조표. 육성마 파일의 commonEventIds가 있으면 공통 이벤트는 그것만 넣는다 */
export function buildEventIndex(files: DeckEventFiles): EventIndex {
  const owners: { owner: EventOwner; events: IndexedEvent[] }[] = [];
  const all: IndexedEvent[] = [];
  const seen = new Set<string>();
  const add = (owner: EventOwner, items: readonly TrainingEvent[]) => {
    const events: IndexedEvent[] = [];
    for (const event of items) {
      if (seen.has(event.id)) continue;
      seen.add(event.id);
      const e = { event, owner, key: textKey(event.nameKo) };
      events.push(e);
      all.push(e);
    }
    if (events.length) owners.push({ owner, events });
  };
  files.supports.forEach((s, slot) => {
    if (s?.file) add({ kind: 'support', id: s.id, slot }, s.file.items);
  });
  if (files.chara?.file) add({ kind: 'chara', id: files.chara.id }, files.chara.file.items);
  if (files.common) {
    const allow = files.chara?.file?.commonEventIds;
    const items =
      allow && allow.length
        ? files.common.items.filter((e) => allow.includes(e.id))
        : files.common.items;
    add({ kind: 'common' }, items);
  }
  for (const { scenarioId, ...event } of files.scenario ?? []) {
    seen.add(event.id);
    all.push({
      event,
      owner: { kind: 'scenario', id: scenarioId },
      key: textKey(event.nameKo),
    });
  }
  for (const event of files.shared ?? [])
    if (!seen.has(event.id)) {
      seen.add(event.id);
      all.push({ event, owner: { kind: 'shared' }, key: textKey(event.nameKo) });
    }
  const map = new Map(all.map((e) => [e.event.id, e]));
  return { all, owners, byId: (id) => map.get(id) };
}

export interface EventMatch {
  id: string;
  score: number;
}

/** 제목 대조 최소 비슷함 */
export const EVENT_MATCH_MIN = 0.62;

/**
 * 이벤트 제목 원문 → 후보(비슷함 순). 같은 제목이 여럿이면(연속 이벤트 단계) 모두 같은 점수로 낸다.
 * 고르는 것은 상태 계산(아직 안 본 가장 이른 단계)이 한다.
 */
export function matchEventTitle(index: EventIndex, raw: string | null): EventMatch[] {
  if (!raw) return [];
  const key = textKey(raw);
  if (key.length < 2) return [];
  const out: EventMatch[] = [];
  for (const e of index.all) {
    const score = similarity(key, e.key);
    if (score >= EVENT_MATCH_MIN) out.push({ id: e.event.id, score });
  }
  if (!out.length) {
    // 라틴·숫자·기호를 잘못 읽은 제목: 한글만으로 다시(한글 4자 이상일 때)
    const hk = hangulKey(raw);
    if (hk.length >= 4)
      for (const e of index.all) {
        const score = similarity(hk, hangulKey(e.event.nameKo)) * 0.95;
        if (score >= EVENT_MATCH_MIN) out.push({ id: e.event.id, score });
      }
  }
  out.sort((a, b) => b.score - a.score);
  const top = out[0]?.score ?? 0;
  // 확실히 낮은 후보는 버린다(같은 점수대만 남김)
  return out.filter((m) => m.score >= top - 0.02);
}

/** 덱을 모를 때 제목 색인 대조 최소 비슷함(전체 카드라 덱 대조보다 높게) */
export const TITLE_LOOKUP_MIN = 0.8;
/** 같은 제목을 가진 주인이 이보다 많으면 주인을 정하지 않는다. 그 이벤트만 가져온다(`eventId`) */
export const TITLE_LOOKUP_MAX_OWNERS = 3;
/** 이보다 많으면(모든 육성마에게 있는 '신년 포부' 등) 찾지 않는다. 자료에서 그다음으로 많은 제목은 9명이다 */
export const TITLE_SHARED_MAX_OWNERS = 12;

export interface TitleOwner {
  kind: 'support' | 'chara';
  id: string;
  /** 같은 제목의 주인이 많아 누구인지 모름: 이 이벤트만 쓴다(`distinctEvents`로 줄여 대조표의 `shared`에 넣는다) */
  eventId?: string;
}

/**
 * 이벤트 제목 색인(`events/titles.json`) → 제목 원문으로 주인(서포트·육성마)을 찾는 함수. 덱이 비었거나 덱 밖 카드의
 * 이벤트일 때, 맞은 주인의 이벤트 파일만 더 불러와 대조표에 넣는 데 쓴다(실기기: 시작 화면을 못 읽어 덱이 비면 0건).
 * 가장 비슷한 묶음(최고점 −0.02 안)의 주인을 돌려준다. TITLE_LOOKUP_MAX_OWNERS를 넘으면 이벤트 id를 함께,
 * TITLE_SHARED_MAX_OWNERS를 넘으면 아무것도 돌려주지 않는다(D112).
 */
export function buildTitleLookup(
  items: readonly TrainingEventTitle[],
): (raw: string | null) => TitleOwner[] {
  const entries = items
    .map((t) => ({ t, key: textKey(t.nameKo) }))
    .filter((e) => e.key.length >= 2);
  return (raw) => {
    if (!raw) return [];
    const key = textKey(raw);
    if (key.length < 4) return [];
    let top = 0;
    const scored: { t: TrainingEventTitle; score: number }[] = [];
    for (const e of entries) {
      const score = similarity(key, e.key);
      if (score >= TITLE_LOOKUP_MIN) {
        scored.push({ t: e.t, score });
        top = Math.max(top, score);
      }
    }
    const found = scored.filter((x) => x.score >= top - 0.02).map((x) => x.t);
    const owners = new Map<string, TitleOwner>(
      found.map((t) => [`${t.owner}:${t.ownerId}`, { kind: t.owner, id: t.ownerId }]),
    );
    if (owners.size <= TITLE_LOOKUP_MAX_OWNERS) return [...owners.values()];
    if (owners.size > TITLE_SHARED_MAX_OWNERS) return [];
    return found.map((t) => ({ kind: t.owner, id: t.ownerId, eventId: t.id }));
  };
}

export interface SkillEntry {
  id: string;
  name: string;
  /** 기본 필요 Pt(모르면 null) */
  cost: number | null;
}

export interface SkillMatch {
  skill: SkillEntry;
  score: number;
  ambiguous: boolean;
  /** 글자까지 맞지 않을 때만: 이름이 가까운 스킬 모두(`SKILL_MATCH_MIN` 이상, 고른 것 포함) */
  near?: { skill: SkillEntry; score: number }[];
}

export interface SkillDictionary {
  byId(id: string): SkillEntry | undefined;
  /** 이름 원문 → 스킬. 애매하면(같은 정도로 가까운 다른 이름) ambiguous */
  match(raw: string): SkillMatch | null;
  /** 어느 스킬 이름과든 조금이라도 닮았는지. 아니면 스킬 이름을 읽은 것이 아니다(D335) */
  resembles?(raw: string): boolean;
}

export const SKILL_MATCH_MIN = 0.7;
/** 심하게 깨진 이름도 이만큼은 닮는다. 배경 그림을 글자로 읽은 것은 이보다 낮다 */
const RESEMBLE_MIN = 0.4;
/** 기억할 대조 결과 수(육성 한 번의 원문은 수백 개) */
const MATCH_MEMO_MAX = 4000;

/**
 * 이름 가운데의 ×를 글자 인식이 x로 읽은 것('앵글링x스키밍', D181). 한글·한자·가나 바로 뒤에 있고 글자가 이어질 때만
 * ×로 본다. 끝의 X('플랜 X')와 영문 이름 안의 x('The Next Phase')는 그대로 둔다
 */
const MIDDLE_X =
  /([\p{sc=Hangul}\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}ー]\s*)[xXｘＸ](?=\s*\p{L})/gu;

/** 스킬 이름 사전. ○·◎ 같은 등급 기호는 글자로 남겨 구분한다 */
export function buildSkillDictionary(skills: readonly SkillEntry[]): SkillDictionary {
  const symKey = (s: string) =>
    textKey(
      s
        .replace(MIDDLE_X, '$1×')
        .replace(/◎/g, ' qqd ')
        .replace(/[○◯]/g, ' qqo ')
        .replace(/[×✕]/g, ' qqx '),
    );
  const entries = skills.map((s) => ({ s, key: symKey(s.name) })).filter((e) => e.key);
  // 이름이 같은 스킬(고유 계승·진화 등)은 구입할 수 있는(비용 있는) 쪽을 먼저(리뷰 7: 힌트가 고유 id로 기록돼 필요 Pt가 비었다)
  const exact = new Map<string, SkillEntry>();
  for (const e of entries) {
    const cur = exact.get(e.key);
    if (!cur || (cur.cost == null && e.s.cost != null)) exact.set(e.key, e.s);
  }
  const ids = new Map(skills.map((s) => [s.id, s]));
  const find = (raw: string): SkillMatch | null => {
    // 원문 정확 일치 → 끝 기호 보정본 정확 일치 → 비슷함(두 키 중 큰 값)
    const keys = gradeSymbolCandidates(raw)
      .map(symKey)
      .filter((k) => k.length >= 2);
    if (!keys.length) return null;
    for (const k of keys) {
      const hit = exact.get(k);
      if (hit) return { skill: hit, score: 1, ambiguous: false };
    }
    const near: NonNullable<SkillMatch['near']> = [];
    let best: SkillMatch | null = null;
    for (const e of entries) {
      const score = Math.max(...keys.map((k) => similarity(k, e.key)));
      if (score < SKILL_MATCH_MIN) continue;
      near.push({ skill: e.s, score });
      if (!best || score > best.score) best = { skill: e.s, score, ambiguous: false, near };
      else if (score === best.score && e.s.name !== best.skill.name) best.ambiguous = true;
      else if (score === best.score && best.skill.cost == null && e.s.cost != null)
        best.skill = e.s;
    }
    return best;
  };
  // 기록을 접을 때마다 같은 원문을 다시 대조한다: 결과를 기억한다(스킬이 2천 개가 넘어 한 번이 몇 ms다)
  const memo = new Map<string, SkillMatch | null>();
  const alike = new Map<string, boolean>();
  return {
    byId: (id) => ids.get(id),
    match(raw) {
      let m = memo.get(raw);
      if (m === undefined) {
        if (memo.size >= MATCH_MEMO_MAX) memo.clear();
        memo.set(raw, (m = find(raw)));
      }
      return m;
    },
    resembles(raw) {
      let yes = alike.get(raw);
      if (yes === undefined) {
        const key = symKey(raw);
        yes = entries.some((e) => similarity(key, e.key) >= RESEMBLE_MIN);
        if (alike.size >= MATCH_MEMO_MAX) alike.clear();
        alike.set(raw, yes);
      }
      return yes;
    },
  };
}

/**
 * 힌트 문구의 스킬 이름 → 스킬. 끝의 ○를 놓쳤거나 다른 글자로 읽어 못 찾으면 ○로 본다('진창길의 힌트', D187):
 * 힌트 문구에는 보통 ○가 나온다. ○와 ◎ 가운데 하나를 글자로 가를 수 없을 때 ○로 보는 것은 인자 이름(D179)과 같다.
 * 짐작한 것이므로 ambiguous다(확인 필요로 보인다). 앞의 낫표를 글자로 읽은 것('r약동')은 떼고 똑같이 맞을 때만 쓴다(D335)
 */
export function matchHintSkill(
  skills: SkillDictionary,
  raw: string,
): ReturnType<SkillDictionary['match']> {
  const found = skills.match(raw);
  if (found?.score === 1 && !found.ambiguous) return found;
  const names = nameStems(raw);
  const bare = names[0]!.replace(/^[a-zA-Z0-9]\s*(?=[가-힣])/, '');
  if (bare !== names[0]) {
    // 비슷하게 맞은 것보다 떼고 똑같이 맞은 것이 먼저다(D440)
    const same = skills.match(bare);
    if (same?.score === 1 && !same.ambiguous) return same;
    names.push(...nameStems(bare));
  }
  if ((found && !found.ambiguous) || /[◎×]\s*$/.test(raw)) return found;
  for (const name of names) {
    const circle = name && skills.match(`${name}○`);
    if (circle && circle.score === 1) return { ...circle, ambiguous: true };
  }
  return found;
}

/** 끝 기호를 놓쳤거나 다른 글자로 읽은 이름에서 기호 앞까지: 문장 부호를 뗀 것, 거기서 한 글자를 더 뗀 것 */
export function nameStems(raw: string): string[] {
  const whole = raw.trim().replace(/[\s,.、。·・:;'"`~-]+$/u, '');
  return [whole, [...whole].slice(0, -1).join('').trim()];
}

// ── 선택지 요약(이벤트 선택지 도우미) ─────────────────────────────────────

export interface Range {
  min: number;
  max: number;
  /** 늘 받는 것이 아님(확률이나 여럿 가운데 하나) */
  random?: true;
}

/** 받는 것을 종류별로 모은 값 */
export interface RewardSummary {
  /** 스탯(스피드… / all / random / lastTrained)별 범위. 분기가 여럿이면 최소·최대 */
  stats: Partial<Record<string, Range>>;
  energy: Range | null;
  maxEnergy: Range | null;
  mood: Range | null;
  skillPt: Range | null;
  bond: Range | null;
  hints: { skillId: string | null; name: string; hintLv: number | null; random?: true }[];
  /** 상태 획득·해소 등 그 밖의 효과(원문 이름) */
  statuses: { name: string; gain: boolean; random?: true }[];
  /** 시나리오에만 있는 것. 양을 모르면 range = null */
  scenario: { name: string; range: Range | null }[];
  chainEnd: boolean;
}

export interface ChoiceSummary extends RewardSummary {
  index: number;
  label: string | null;
  kind: EventChoice['kind'];
  /** 여러 결과 가운데 하나만 받거나 분기 이름("성공 시" 등)이 있음 */
  branched: boolean;
  /** 결과를 모름(자료에 결과가 없음) */
  unknown: boolean;
  /** 이 가운데 하나만 받는다(하나뿐이면 비어 있음). 위의 값은 이것을 모두 합친 범위다 */
  branches: (RewardSummary & { when: string | null })[];
  /** 조건(원문)이 맞으면 위에 더해 받는 것 */
  extras: (RewardSummary & { when: string })[];
}

type Amount = { value: number; max?: number | undefined; random?: true | undefined };
const widen = (r: Range | null | undefined, { value: v, max = v, random }: Amount): Range => {
  const lo = Math.min(v, max);
  const hi = Math.max(v, max);
  return {
    min: r ? Math.min(r.min, lo) : lo,
    max: r ? Math.max(r.max, hi) : hi,
    ...(random && (!r || r.random) ? { random } : {}),
  };
};

function summarizeRewards(outcomes: readonly { rewards: readonly EventReward[] }[]): RewardSummary {
  const s: RewardSummary = {
    stats: {},
    energy: null,
    maxEnergy: null,
    mood: null,
    skillPt: null,
    bond: null,
    hints: [],
    statuses: [],
    scenario: [],
    chainEnd: false,
  };
  const hintKeys = new Map<string, RewardSummary['hints'][number]>();
  for (const o of outcomes)
    for (const r of o.rewards) {
      switch (r.type) {
        case 'stat':
          s.stats[r.stat] = widen(s.stats[r.stat], r);
          break;
        case 'energy':
          s.energy = widen(s.energy, r);
          break;
        case 'maxEnergy':
          s.maxEnergy = widen(s.maxEnergy, r);
          break;
        case 'mood':
          s.mood = widen(s.mood, r);
          break;
        case 'skillPt':
          s.skillPt = widen(s.skillPt, r);
          break;
        case 'bond':
          s.bond = widen(s.bond, r);
          break;
        case 'skillHint': {
          const k = r.skillId ?? r.nameKo;
          const had = hintKeys.get(k);
          // 늘 받는 결과가 하나라도 있으면 가끔 받는 것이 아니다
          if (had && !r.random) delete had.random;
          if (had) break;
          const hint: RewardSummary['hints'][number] = {
            skillId: r.skillId,
            name: r.nameKo,
            hintLv: r.hintLvMax ?? r.hintLv,
            ...(r.random ? { random: r.random } : {}),
          };
          hintKeys.set(k, hint);
          s.hints.push(hint);
          break;
        }
        case 'status':
          s.statuses.push({
            name: r.nameKo,
            gain: r.gain,
            ...(r.random ? { random: r.random } : {}),
          });
          break;
        case 'chainEnd':
          s.chainEnd = true;
          break;
        case 'scenario': {
          const had = s.scenario.find((x) => x.name === r.nameKo);
          const range = r.value === undefined ? null : widen(had?.range, { value: r.value });
          if (had) had.range = range ?? had.range;
          else s.scenario.push({ name: r.nameKo, range });
          break;
        }
        default:
          break;
      }
    }
  return s;
}

/** 선택지 하나의 결과를 표시용으로 모은다. 조건이 맞아야 더해 받는 것은 섞지 않고 `extras`에 둔다 */
export function summarizeChoice(choice: EventChoice): ChoiceSummary {
  const { results, extras } = choiceResults(choice);
  return {
    index: choice.index,
    label: choice.label,
    kind: choice.kind,
    ...summarizeRewards(results),
    unknown: !choice.outcomes.length,
    branched: results.length > 1 || results.some((o) => o.when !== null),
    branches:
      results.length > 1 ? results.map((o) => ({ when: o.when, ...summarizeRewards([o]) })) : [],
    extras: extras.map((o) => ({ when: o.when!, ...summarizeRewards([o]) })),
  };
}

/** 선택지가 줄 수 있는 힌트(조건이 맞아야 받는 것까지). 늘 받는 것이 먼저다 */
export const choiceHints = (s: ChoiceSummary): RewardSummary['hints'] => [
  ...s.hints,
  ...s.extras.flatMap((x) => x.hints),
];

/** 이벤트가 주는 스킬 힌트(모든 선택지 합, 중복 제거) */
export function eventHints(event: TrainingEvent): { skillId: string | null; name: string }[] {
  const out = new Map<string, { skillId: string | null; name: string }>();
  for (const c of event.choices)
    for (const o of c.outcomes)
      for (const r of o.rewards)
        if (r.type === 'skillHint')
          out.set(r.skillId ?? r.nameKo, { skillId: r.skillId, name: r.nameKo });
  return [...out.values()];
}
