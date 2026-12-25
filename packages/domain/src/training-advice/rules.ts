/**
 * 추천 규칙(TRN-13). 규칙 하나 = 함수 하나이고, 근거가 되는 값이 하나라도 없으면 null을 낸다.
 * 더하거나 빼려면 `ADVICE_RULES`만 고친다. 앞에 있는 규칙이 먼저다
 */
import {
  eventHints,
  eventStatus,
  hintRows,
  learnedSkills,
  type HintRow,
  type Mood,
} from '../training/index.ts';
import {
  avoidsRest,
  beforeCamp,
  CAMP_READY_ENERGY,
  FAIL_ENERGY,
  hasSummerCamp,
  inCampMonths,
  LAST_YEAR_TURN,
} from './limits.ts';
import { SCENARIO_RULES } from './scenario.ts';
import {
  STAT_KEYS,
  type Advice,
  type AdviceGroup,
  type AdviceInput,
  type AdviceRule,
  type AdviceTurn,
  type StatGap,
} from './types.ts';

/** 쉬거나 외출할 수 있는 턴. 레이스 날(남은 턴 0), 파이널즈, 시기를 모르는 턴은 뺀다 */
function freeTurn(i: AdviceInput): AdviceTurn | null {
  const t = i.turn;
  if (!t || t.turn <= 0 || t.turn > LAST_YEAR_TURN || t.turnsLeft === 0) return null;
  return avoidsRest(i.scenarioId) ? null : t;
}

/** 체력이 낮아 훈련이 실패할 수 있음 */
export const lowEnergy: AdviceRule = (i) => {
  const t = freeTurn(i);
  return t?.energy != null && t.energy <= FAIL_ENERGY
    ? { kind: 'low-energy', energy: t.energy }
    : null;
};

/** 여름 합숙 직전인데 체력에 여유가 있음 */
export const campReady: AdviceRule = (i) => {
  const t = freeTurn(i);
  if (!t || !hasSummerCamp(i.scenarioId) || !beforeCamp(t.turn)) return null;
  return t.energy != null && t.energy <= CAMP_READY_ENERGY
    ? { kind: 'before-camp', energy: t.energy }
    : null;
};

const LOW_MOODS: readonly (Mood | null)[] = ['bad', 'worst'];
/** 의욕이 보통보다 낮음. 7~8월에는 외출이 없을 수 있어, 합숙을 아는 시나리오에서만 휴식으로 권한다 */
export const lowMood: AdviceRule = (i) => {
  const t = freeTurn(i);
  if (!t?.mood || !LOW_MOODS.includes(t.mood)) return null;
  const camp = inCampMonths(t.turn);
  if (camp && !hasSummerCamp(i.scenarioId)) return null;
  return { kind: 'low-mood', mood: t.mood, camp };
};

/**
 * 공략의 목표에 모자란 스탯(많이 모자란 순). 목표 스탯은 끝날 때의 값이라 모자란 양과 순서만 낸다. 목표의 주자를 키울
 * 때만 쓴다. 목표가 있는 스탯을 하나라도 못 읽었으면 순서를 알 수 없어 null
 */
export function shortfalls(
  i: Pick<AdviceInput, 'turn' | 'targetStats' | 'runnerCardId' | 'trainee'>,
): StatGap[] | null {
  if (!i.turn || !i.targetStats || !i.runnerCardId || i.trainee !== i.runnerCardId) return null;
  const gaps: StatGap[] = [];
  for (const [k, stat] of STAT_KEYS.entries()) {
    const target = i.targetStats[stat];
    if (target == null) continue;
    const value = i.turn.stats[k];
    if (value == null) return null;
    if (value < target) gaps.push({ stat, value, target, gap: target - value });
  }
  return gaps.sort((a, b) => b.gap - a.gap);
}

/** 목표에 가장 모자란 스탯과 그다음 */
export const statGap: AdviceRule = (i) => {
  const [first, second] = shortfalls(i) ?? [];
  return first ? { kind: 'stat-gap', first, second: second ?? null } : null;
};

export const isKey = (i: AdviceInput, id: string) => {
  const g = i.gradeOf(id);
  return g === 'required' || g === 'core';
};

/** 지금 Pt로 함께 살 수 있는 핵심 스킬(필수 먼저, 싼 것 먼저). 애매하게 읽은 힌트는 뺀다 */
function affordable(i: AdviceInput): string[] {
  let left = i.turn?.skillPt;
  const tiers = i.tiers;
  // 스킬 계열을 모르면 상위 단계의 비용이 실제보다 싸게 나온다
  if (left == null || !tiers) return [];
  const owned = learnedSkills(i.state, i.tiers);
  const rank = (r: HintRow) => (i.gradeOf(r.skillId) === 'required' ? 0 : 1);
  const picked: HintRow[] = [];
  for (;;) {
    // 하나를 고를 때마다 비용을 다시 센다: 상위 단계의 비용에는 아직 안 산 하위 단계가 들어 있다
    const budget = left;
    const [next] = hintRows(i.state, i.skills, { tiers, owned: [...owned] })
      .filter((r) => r.hintLv > 0 && !r.uncertain && r.cost != null && r.cost <= budget)
      .filter((r) => !owned.has(r.skillId) && isKey(i, r.skillId))
      .sort((a, b) => rank(a) - rank(b) || a.cost! - b.cost!);
    if (!next) break;
    picked.push(next);
    left -= next.cost!;
    for (const id of [next.skillId, ...tiers.lower(next.skillId)]) owned.add(id);
  }
  // 상위 단계까지 사면 하위 단계는 따로 적지 않는다
  return picked
    .filter((r) => !picked.some((x) => tiers.lower(x.skillId).includes(r.skillId)))
    .map((r) => r.name);
}

const buy = (i: AdviceInput, ending: boolean): Advice | null => {
  const names = affordable(i);
  return names.length ? { kind: 'buy-skills', skillPt: i.turn!.skillPt!, names, ending } : null;
};
const isFinals = (i: AdviceInput) => (i.turn?.turn ?? 0) > LAST_YEAR_TURN;
/** 파이널즈: 살 수 있는 핵심 스킬이 남아 있음 */
export const buyBeforeEnd: AdviceRule = (i) => (isFinals(i) ? buy(i, true) : null);
/** 그 전: 핵심 스킬을 살 Pt가 있음 */
export const buySkills: AdviceRule = (i) => (isFinals(i) ? null : buy(i, false));

/** 덱의 서포트 카드 가운데 아직 못 얻은 핵심 스킬을 가장 많이 주는 카드의 남은 이벤트 */
export const keyEvents: AdviceRule = (i) => {
  if (!i.events || isFinals(i)) return null;
  const s = i.state;
  const owned = learnedSkills(i.state, i.tiers);
  let best: Extract<Advice, { kind: 'key-events' }> | null = null;
  // 못 받은 힌트(TRN-14)와 같은 판정: 못 읽었어도 지나갔거나 끊긴 이벤트는 남은 것이 아니다
  const status = eventStatus(s, i.events);
  for (const o of i.events.owners) {
    if (o.owner.kind !== 'support' || !s.deck.supports.includes(o.owner.id)) continue;
    const left = o.events.filter((e) => !s.seen[e.event.id] && status(e) === 'left');
    const names = [...new Set(left.flatMap((e) => eventHints(e.event).map((h) => h.skillId)))]
      .filter((id) => id != null)
      .filter((id) => !owned.has(id) && isKey(i, id))
      .flatMap((id) => i.skills?.byId(id)?.name ?? []);
    if (names.length > (best?.names.length ?? 0))
      best = { kind: 'key-events', supportId: o.owner.id, names };
  }
  return best;
};

/**
 * 규칙 목록(앞이 먼저). 한 줄에서는 하나만 낸다: 체력·의욕을 함께 말하면 두 자리를 다 쓴다.
 * 기믹은 이미 기믹 카드(TRN-08)가 같은 화면에 알리므로 넣지 않는다
 */
export const ADVICE_RULES: readonly (
  | { group: AdviceGroup; rules: readonly AdviceRule[] }
  /** 우정 훈련 → 우정 쌓기 → 핵심 힌트(`trainings.ts`) */
  | { group: 'trainings' }
)[] = [
  { group: 'condition', rules: [lowEnergy, campReady, lowMood] },
  { group: 'skills', rules: [buyBeforeEnd] },
  { group: 'scenario', rules: SCENARIO_RULES },
  { group: 'trainings' },
  { group: 'stats', rules: [statGap] },
  { group: 'skills', rules: [buySkills] },
  { group: 'events', rules: [keyEvents] },
];
