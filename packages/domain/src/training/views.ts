/**
 * 상태 → 표시용 계산(TRN-02~04): 카드별 남은 이벤트, 힌트 표, 턴 타임라인(행동 추정), 목표 비중 대비 진행.
 */
import { autoCost, hintCost, purchaseLower, type BudgetSkills } from '../budget/index.ts';
import {
  eventHints,
  type EventIndex,
  type EventOwner,
  type IndexedEvent,
  type SkillDictionary,
} from './catalog.ts';
import { eventStatus } from './event-progress.ts';
import { FROM_START, joinedAt } from './joined.ts';
import type { HintState, MenuGains, TrainingState, TurnSnapshot, Unresolved } from './session.ts';
import { DEBUT_TURN, STAT_KEYS, type StatName } from './text.ts';

export interface RemainingEvent {
  id: string;
  nameKo: string;
  step: number | null;
  seen: boolean;
  /** 보지는 못했지만 확실히 지나갔거나 이어질 수 없음 */
  gone: boolean;
  /** 이어받은 육성에서, 이어받기 전에 지나갔는지 모름. 남은 수에 넣지 않는다 */
  unknown?: true;
  hints: { skillId: string | null; name: string }[];
}

export interface OwnerEvents {
  owner: EventOwner;
  events: RemainingEvent[];
  total: number;
  remaining: number;
  /** 지나갔는지 모르는 이벤트의 수. 이어받은 육성에서 하나라도 있을 때만 */
  unknown?: number;
  /** 남은 이벤트가 주는 힌트 스킬 id */
  remainingHintSkills: string[];
}

/**
 * 소유자(덱 칸·육성마·공통)별 이벤트 목록과 남은 수. 못 보고 지나간 것은 남은 수에서 빼고 목록에는 둔다: 사용자가 고칠 수 있다.
 * 지나갔는지 확실하지 않으면 남은 것으로 센다. 이어받은 육성에서는 지나갔는지 모르는 것이 많아 남은 수에서 빼고 따로 센다(T29). 대조표에는 제목으로 찾은 덱 밖 카드도 있다: 덱이 찼으면 뺀다(D244).
 * 모르는 칸이 있으면 그 칸의 카드일 수 있어 보인다
 */
export function remainingEvents(state: TrainingState, index: EventIndex): OwnerEvents[] {
  const status = eventStatus(state, index);
  const joined = joinedAt(state) != null;
  const full = !state.deck.supports.includes(null);
  const owners = index.owners.filter(
    ({ owner }) => !full || owner.kind !== 'support' || state.deck.supports.includes(owner.id),
  );
  return owners.map(({ owner, events }) => {
    const list = events.map((e: IndexedEvent) => ({
      id: e.event.id,
      nameKo: e.event.nameKo,
      step: e.event.step,
      seen: !!state.seen[e.event.id],
      gone: !state.seen[e.event.id] && status(e) === 'gone',
      ...(joined && !state.seen[e.event.id] && status(e) === 'unknown'
        ? { unknown: true as const }
        : {}),
      hints: eventHints(e.event),
    }));
    const left = list.filter((e) => !e.seen && !e.gone && !e.unknown);
    const unknown = list.filter((e) => e.unknown).length;
    return {
      owner,
      events: list,
      total: list.length,
      remaining: left.length,
      ...(unknown ? { unknown } : {}),
      remainingHintSkills: [
        ...new Set(
          left.flatMap((e) => e.hints.map((h) => h.skillId).filter((x): x is string => !!x)),
        ),
      ],
    };
  });
}

/** '확인 필요' 한 줄. 같은 이벤트를 거듭 읽은 기록은 한 줄로 모은다(D180) */
export interface UnresolvedRow {
  /** 처음 기록의 key */
  key: string;
  kind: Unresolved['kind'];
  /** 가장 많이 읽은 글자(같으면 먼저 읽은 것) */
  text: string;
  /** 묶인 기록 모두 */
  keys: string[];
  /**
   * 사용자에게 보일 줄인지. 선택지를 읽지 못한 이벤트는 아니다(D194): 자료에 없는 이야기·레이스 앞뒤 이벤트라 할 일이 없다.
   * 버블이 모르는 이벤트를 알리는 기준(`hasChoices`)과 같다
   */
  needsReview: boolean;
}

export function unresolvedRows(list: readonly Unresolved[]): UnresolvedRow[] {
  const groups = new Map<string, Unresolved[]>();
  for (const u of list) {
    const id = `${u.kind}|${u.group ?? u.key}`;
    groups.set(id, [...(groups.get(id) ?? []), u]);
  }
  return [...groups.values()].map((us) => {
    const count = (t: string) => us.filter((u) => u.text === t).length;
    const text = us.reduce((best, u) => (count(u.text) > count(best) ? u.text : best), us[0]!.text);
    return {
      key: us[0]!.key,
      kind: us[0]!.kind,
      text,
      keys: us.map((u) => u.key),
      needsReview: us.some((u) => u.kind !== 'event' || !!u.choices),
    };
  });
}

/**
 * 배운 스킬과 그 아래 단계(◎를 배웠으면 ○는 살 것이 아니다). 진화한 스킬을 배웠으면 진화 전 스킬도 배운 것이다. 사용자가 배우지 않은 것으로 고친 스킬은 넣지 않는다
 */
export function learnedSkills(
  state: Pick<TrainingState, 'acquired'>,
  tiers?: BudgetSkills | null,
): Set<string> {
  const allowed = (id: string) => state.acquired[id]?.acquired !== false;
  const got = Object.keys(state.acquired).filter((id) => state.acquired[id]!.acquired);
  const bases = got.flatMap((id) => tiers?.byId(id)?.evolvesFrom?.skillId ?? []).filter(allowed);
  return new Set(
    [...got, ...bases]
      .flatMap((id) => [id, ...(tiers ? purchaseLower(tiers, id) : [])])
      .filter(allowed),
  );
}

export interface HintRow {
  skillId: string;
  name: string;
  hintLv: number;
  baseCost: number | null;
  /**
   * 필요 Pt(추정): 구입장(T13)과 같은 계산 — 기본 비용 × (100 − 힌트 할인 − 상태 할인)% 내림,
   * 상위 단계(◎·금색)는 아직 사지 않은 하위 단계 비용을 더한다(하위 힌트는 이 표의 Lv, 없으면 Lv0).
   * 배운 스킬은 null(D180)
   */
  cost: number | null;
  uncertain: boolean;
  manual: boolean;
  /** 이미 배움 */
  acquired: boolean;
  sources: string[];
}

export interface HintCostOptions {
  /** 스킬 계열(하위 단계)을 아는 사전. 없으면 하위 단계 합산 없이 힌트 할인만 */
  tiers?: BudgetSkills | null;
  /** 상태 할인(0·4·10, 구입장 설정과 같은 값) */
  discount?: number;
  /** 기록에서 배운 것 말고도 습득한 것으로 볼 스킬(하위 단계 비용에서 뺀다) */
  owned?: readonly string[];
}

/** 힌트 표(필요 Pt는 `@uma/domain/budget`의 비용 계산 한 곳). 정렬은 화면이 정한다 */
export function hintRows(
  state: TrainingState,
  skills: SkillDictionary | null,
  opts: HintCostOptions = {},
): HintRow[] {
  const discount = opts.discount ?? 0;
  const learned = learnedSkills(state, opts.tiers);
  const owned = new Set([...learned, ...(opts.owned ?? [])]);
  // 구입장이 힌트를 받아 만드는 행과 같은 모양(힌트 Lv, 습득 여부)
  const rows = [
    ...Object.values(state.hints).map((h) => ({
      skillId: h.skillId,
      hintLv: h.hintLv,
      owned: owned.has(h.skillId),
    })),
    ...[...owned]
      .filter((id) => !state.hints[id])
      .map((id) => ({ skillId: id, hintLv: null, owned: true })),
  ];
  return Object.values(state.hints).map((h: HintState) => {
    const s = skills?.byId(h.skillId);
    const base = s?.cost ?? null;
    const acquired = learned.has(h.skillId);
    const cost = acquired
      ? null
      : opts.tiers
        ? autoCost({ skillId: h.skillId, hintLv: h.hintLv }, rows, opts.tiers, discount)
        : hintCost(base, h.hintLv, discount);
    return {
      skillId: h.skillId,
      name: s?.name ?? h.skillId,
      hintLv: h.hintLv,
      baseCost: base,
      cost,
      uncertain: h.uncertain,
      manual: h.manual,
      acquired,
      sources: h.sources,
    };
  });
}

/** 구입장으로 보낼 힌트(skillBudget.importCandidates payload의 hints). 배운 스킬과 확인하지 않은 힌트는 뺀다(B19) */
export function hintsForBudget(
  state: TrainingState,
  tiers?: BudgetSkills | null,
): { skillId: string; hintLv: number }[] {
  const learned = learnedSkills(state, tiers);
  return Object.values(state.hints)
    .filter((h) => h.hintLv > 0 && !h.uncertain && !learned.has(h.skillId))
    .map((h) => ({ skillId: h.skillId, hintLv: h.hintLv }));
}

/**
 * 구입장에 습득으로 알릴 스킬(payload의 owned): 힌트를 받은 것(앞서 구입장에 보냈을 수 있다)과, 보내는 힌트의 아래 단계
 * (상위 단계의 비용이 달라진다) 가운데 배운 것만
 */
export function learnedForBudget(state: TrainingState, tiers?: BudgetSkills | null): string[] {
  const about = Object.keys(state.hints).flatMap((id) => [
    id,
    ...(tiers ? purchaseLower(tiers, id) : []),
  ]);
  const learned = learnedSkills(state, tiers);
  return [...new Set(about)].filter((id) => learned.has(id));
}

/** rest = 체력을 채운 턴: 휴식이거나 외출이다. 외출의 이벤트인지 자료에 없어 가리지 못한다(D346) */
export type TurnAction =
  { kind: 'race' } | { kind: 'train'; stat: StatName } | { kind: 'rest' } | { kind: 'unknown' };

export interface TimelineRow extends TurnSnapshot {
  /** 직전 기록 턴 대비 스탯 변화(모르면 null) */
  delta: (number | null)[];
  /** 화면 변화로 추정한 행동(직전 턴 → 이 턴) */
  action: TurnAction | null;
}

/** 휴식 뒤 이벤트로 스탯이 조금 오를 수 있다(실기기 APK 120: 체력 +64, 근성 +10) */
const REST_ENERGY = 25;
const REST_STAT_MAX = 15;
/** 한 턴에 이만큼 오르는 것은 휴식뿐이다. 이벤트로 스탯이 더 올라도 휴식으로 본다(실기기 APK 121: 체력 30 → 90, 근성 오름) */
const REST_SURE = 40;

/**
 * 메뉴에서 읽은 상승량이 스탯·Pt 변화와 똑같은 훈련(D169). 못 읽은 칸이 있어 역시 맞을 수 있는 훈련이 또 있으면 모른다
 */
function trainedFromMenu(
  menu: readonly MenuGains[],
  stats: readonly number[],
  pt: number | null,
): StatName | null {
  if (pt == null || !stats.some((v) => v > 0)) return null;
  const now = [...stats, pt];
  const cells = (r: MenuGains) => STAT_KEYS.map((_, i) => r.gains[i] ?? null).concat(r.skillPt);
  // 못 읽은 칸은 표시는 있던 칸이라 그만큼 올라야 한다
  const fits = menu.filter((r) =>
    cells(r).every((v, i) => (v == null ? now[i]! > 0 : v === now[i])),
  );
  const [only] = fits;
  return only && fits.length === 1 && cells(only).every((v) => v != null) ? only.selected : null;
}

/** 레이스가 주는 스킬 Pt의 아래 끝(실황 58편) */
const RACE_PT_MIN = 40;
/** 레이스로 오르는 스탯의 합의 위 끝. 섬 특훈과 큰 이벤트가 겹친 턴을 뺀다 */
const RACE_STATS_MAX = 80;
/** 레이스 뒤에 체력이 이보다 오르지 않는다. 휴식·외출을 뺀다 */
const RACE_ENERGY_MAX = 10;
/** 눌러 본 훈련을 모를 때: 훈련은 체력이 이보다 많이 줄어드는 일이 많다 */
const RACE_ENERGY_MIN = -16;

/**
 * 레이스를 뛴 것이 확실한지(T25): 스탯은 조금만 오르고 스킬 Pt가 많이 올랐다. 눌러 본 훈련 가운데 이 변화가 나올 수 있는 것이
 * 있으면 아니다. 실황 58편에서 이 조건에 든 턴은 거의 모두 레이스였다(`tools/live-runs`의 race-turn 시험).
 * 스킬을 사서 Pt가 줄었으면 모른다
 */
function racedFrom(
  menu: readonly MenuGains[],
  stats: readonly number[],
  pt: number | null,
  energy: number,
): boolean {
  if (pt == null || pt < RACE_PT_MIN || energy > RACE_ENERGY_MAX) return false;
  const sum = stats.reduce((a, b) => a + b, 0);
  if (sum > RACE_STATS_MAX) return false;
  // 눌러 본 훈련을 못 봤으면 더 뚜렷할 때만
  if (!menu.length) return pt > sum * 2 && energy >= RACE_ENERGY_MIN;
  const now = [...stats, pt];
  const possible = menu.some((r) =>
    [...STAT_KEYS.map((_, i) => r.gains[i] ?? null), r.skillPt].every(
      (v, i) => v == null || v <= now[i]!,
    ),
  );
  return pt > sum * 1.2 && !possible;
}

/**
 * 바로 앞 턴과의 차이로 행동 추정. 뚜렷할 때만 정하고 나머지는 모름으로 둔다(D114).
 * - 앞 턴에 눌러 본 훈련(menu) 가운데 상승량이 변화와 똑같은 것이 하나뿐이면 그 훈련이다
 * - 휴식: 체력이 크게 올랐고 스탯은 그대로거나 조금만 올랐다
 * - 훈련: 한 스탯이 가장 크게 올랐고 체력이 그 훈련답게 바뀌었다(지능은 거의 그대로, 나머지는 줄어든다). 레이스는 체력이
 *   거의 줄지 않고, 여러 스탯과 스킬 Pt가 함께 크게 오른다
 */
export function inferAction(
  prev: TurnSnapshot,
  cur: TurnSnapshot,
  menu: readonly MenuGains[] = [],
): TurnAction {
  const unknown: TurnAction = { kind: 'unknown' };
  if (cur.turn !== prev.turn + 1) return unknown;
  // 데뷔전 턴과 '실전' 턴에는 레이스만 할 수 있다
  if (prev.turn === DEBUT_TURN || prev.raceDay) return { kind: 'race' };
  const d: number[] = [];
  for (const i of STAT_KEYS.keys()) {
    const a = prev.stats[i];
    const b = cur.stats[i];
    if (a == null || b == null) return unknown;
    d.push(b - a);
  }
  // 가려져 앞 턴의 값을 이어 온 칸으로는 변화를 모른다(D350)
  if (prev.carried || cur.carried) return unknown;
  const gotPt = prev.skillPt != null && cur.skillPt != null ? cur.skillPt - prev.skillPt : null;
  const trained = trainedFromMenu(menu, d, gotPt);
  if (trained) return { kind: 'train', stat: trained };
  if (prev.energy == null || cur.energy == null) return unknown;
  const energy = cur.energy - prev.energy;
  if (racedFrom(menu, d, gotPt, energy)) return { kind: 'race' };
  const max = Math.max(...d);
  if (
    (max <= 0 && energy >= 15) ||
    (max <= REST_STAT_MAX && energy >= REST_ENERGY) ||
    energy >= REST_SURE
  )
    return { kind: 'rest' };
  const second = [...d].sort((a, b) => b - a)[1]!;
  const pt = gotPt ?? 0;
  // 훈련은 스탯 두세 가지만 올린다. Pt가 스탯보다 많이 올랐으면 레이스일 수 있다
  if (max < 5 || max === second || d.filter((x) => x > 0).length > 3 || pt > max) return unknown;
  const stat = STAT_KEYS[d.indexOf(max)]!;
  const fits = stat === 'wit' ? energy >= -3 && energy <= 15 : energy <= -5;
  return fits ? { kind: 'train', stat } : unknown;
}

/** 스킬 Pt가 이보다 적게 올랐으면 레이스가 아니다(실황 58편에서 레이스 턴의 1%만 이보다 적었다) */
const NO_RACE_PT = 30;

/** 그 턴에 레이스를 뛰었는지. 모르면 null */
function raced(state: TrainingState, turn: number): boolean | null {
  const at = (t: number) => state.turns.find((x) => x.turn === t);
  const prev = at(turn);
  const cur = at(turn + 1);
  // 데뷔전 턴에는 레이스만 할 수 있어 읽은 기록이 없어도 안다(D441)
  if (turn === DEBUT_TURN) return true;
  if (!prev || !cur) return prev?.raceDay ? true : null;
  const action = inferAction(prev, cur, state.menus[turn]);
  if (action.kind === 'race') return true;
  if (action.kind === 'train') return false;
  if (prev.carried?.skillPt || cur.carried?.skillPt) return null;
  const pt = prev.skillPt != null && cur.skillPt != null ? cur.skillPt - prev.skillPt : null;
  return pt != null && pt >= 0 && pt < NO_RACE_PT ? false : null;
}

/**
 * 지금 턴 바로 앞까지 쉬지 않고 이은 레이스 수(T25). 화면으로 확실한 것만 센다.
 * 2 이상이면 '적어도 그만큼'이다(더 앞을 몰라도 낸다). 0과 1은 그 앞 턴이 레이스가 아닌 것을 알 때만 내고, 모르면 null
 */
export function racesInRow(state: TrainingState): number | null {
  const now = state.turns.at(-1)?.turn;
  if (!now) return null;
  let n = 0;
  let last: boolean | null = null;
  for (let t = now - 1; t > 0; t--) {
    last = raced(state, t);
    if (!last) break;
    n++;
  }
  return n >= 2 || last === false || now === 1 ? n : null;
}

/** 그 턴에 우정 훈련을 했는지. 모르면 null */
function friendshipAt(state: TrainingState, turn: number): boolean | null {
  const menu = state.menus[turn] ?? [];
  const lit = STAT_KEYS.map((_, k) => {
    const seen = menu.map((r) => r.friendshipButtons?.[k]);
    return seen.includes(true) || (seen.includes(false) ? false : null);
  });
  // 테두리가 하나도 뜨지 않았으면 무엇을 했든 아니다
  if (lit.every((x) => x === false)) return false;
  const at = (t: number) => state.turns.find((x) => x.turn === t);
  const [prev, cur] = [at(turn), at(turn + 1)];
  const action = prev && cur && inferAction(prev, cur, menu);
  if (action?.kind === 'rest' || action?.kind === 'race') return false;
  return action?.kind === 'train' ? lit[STAT_KEYS.indexOf(action.stat)]! : null;
}

/**
 * 지금 턴 앞까지 우정 훈련을 한 적이 있는지. 모든 턴을 확실히 알 때만 '없음'(false)이고, 못 읽은 턴이 있거나 도중에 이어받았으면 null이다.
 * 첫 두 턴은 못 읽는 일이 있어(`joinedAt`) 없는 것으로 본다: 실황 58편에서 우정 훈련은 3턴부터 떴다
 */
export function usedFriendship(state: TrainingState): boolean | null {
  const now = state.turns.at(-1)?.turn;
  if (!now || joinedAt(state) != null) return null;
  let known = true;
  for (let t = FROM_START + 1; t < now; t++) {
    const used = friendshipAt(state, t);
    if (used) return true;
    known &&= used === false;
  }
  return known ? false : null;
}

export function timeline(state: TrainingState): TimelineRow[] {
  return state.turns.map((t, i) => {
    const prev = i > 0 ? state.turns[i - 1]! : null;
    return {
      ...t,
      delta: STAT_KEYS.map((_, k) => {
        const a = prev?.stats[k];
        const b = t.stats[k];
        return a != null && b != null ? b - a : null;
      }),
      action: prev ? inferAction(prev, t, state.menus[prev.turn]) : null,
    };
  });
}

export interface StatProgress {
  stat: StatName;
  value: number | null;
  /** 지금 합계 중 이 스탯 몫 0~1 */
  share: number | null;
  /** 목표 비중 0~1 */
  target: number;
  /** 같은 합계를 목표 비중대로 나눴을 때 값 */
  targetValue: number | null;
}

/** 목표 스탯 비중(GOAL-02 statProfile.weights) 대비 지금 스탯 분포 */
export function statProgress(
  stats: readonly (number | null)[],
  weights: Readonly<Record<StatName, number>>,
): StatProgress[] {
  const known = stats.every((v) => v != null);
  const total = known ? (stats as number[]).reduce((a, b) => a + b, 0) : null;
  const wsum = STAT_KEYS.reduce((a, k) => a + (weights[k] ?? 0), 0) || 1;
  return STAT_KEYS.map((stat, i) => {
    const value = stats[i] ?? null;
    const target = (weights[stat] ?? 0) / wsum;
    return {
      stat,
      value,
      share: total && value != null ? value / total : null,
      target,
      targetValue: total != null ? Math.round(total * target) : null,
    };
  });
}
