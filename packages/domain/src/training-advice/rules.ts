/**
 * 추천의 근거(TRN-13). 근거 하나 = 함수 하나이고, 필요한 값이 하나라도 없으면 null을 낸다.
 * 무엇이 먼저인지는 `turn-choice.ts`가 정한다
 */
import {
  DEBUT_TURN,
  eventHints,
  eventStatus,
  hintRows,
  joinedAt,
  learnedSkills,
  type HintRow,
  type Mood,
} from '../training/index.ts';
import {
  beforeCamp,
  CAMP_READY_ENERGY,
  FAIL_ENERGY,
  inCampMonths,
  LAST_YEAR_TURN,
  within,
} from './limits.ts';
import { purchaseLower, type BudgetSkills } from '../budget/index.ts';
import { statRoom } from './caps.ts';
import { comingStat } from './fixed.ts';
import { skillBonusFor } from './skill-bonus.ts';
import { styleOf } from './scenario.ts';
import {
  STAT_KEYS,
  type Advice,
  type AdviceInput,
  type AdviceRule,
  type AdviceTurn,
  type StatGap,
} from './types.ts';

const isFinals = (i: AdviceInput) => (i.turn?.turn ?? 0) > LAST_YEAR_TURN;

/** 턴을 쓰는 행동을 고를 수 있는 턴. 레이스 날(남은 턴 0, 데뷔전 턴), 파이널즈, 시기를 모르는 턴은 뺀다 */
export function freeTurn(i: AdviceInput): AdviceTurn | null {
  const t = i.turn;
  return !t || t.turn <= 0 || isFinals(i) || raceOnly(i) ? null : t;
}
/**
 * 목표 레이스의 날과 데뷔전: 레이스만 할 수 있다. '실전'(남은 턴 0)을 읽었으면 눌러 본 훈련은 앞 턴의 것이다. 못 읽고 데뷔전 턴으로
 * 짐작했을 때만, 훈련을 눌러 봤으면 짐작이 틀린 것으로 본다
 */
export const raceOnly = ({ turn, menus }: AdviceInput) =>
  turn?.turnsLeft === 0 || (turn?.turn === DEBUT_TURN && !menus?.length);
/** 쉬거나 외출할 수 있는 턴. 파이널즈에도 레이스 사이의 훈련하는 턴에는 쉴 수 있다(D495) */
const restTurn = (i: AdviceInput): AdviceTurn | null =>
  styleOf(i.scenarioId)?.refill ? null : isFinals(i) && !raceOnly(i) ? i.turn : freeTurn(i);

/** 외출이 따로 없는 합숙 중: 7~8월과, 파이널즈가 합숙인 시나리오의 파이널즈 */
export const inCamp = (i: AdviceInput) =>
  inCampMonths(i.turn?.turn ?? 0) || (isFinals(i) && !!styleOf(i.scenarioId)?.finalsCamp);

/** 고를 수 있는 턴에 [양호실]이 켜져 있음 */
export const infirmaryLit = (i: AdviceInput) => freeTurn(i)?.infirmary === true;

/** 체력이 낮아 훈련이 실패할 수 있으면 그 체력 */
export function lowEnergy(i: AdviceInput): number | null {
  const e = restTurn(i)?.energy;
  return e != null && e <= FAIL_ENERGY ? e : null;
}

/** 여름 합숙 직전인데 체력에 여유가 있으면 그 체력 */
export function campReady(i: AdviceInput): number | null {
  const t = restTurn(i);
  if (!t || !styleOf(i.scenarioId)?.camp || !beforeCamp(t.turn)) return null;
  return t.energy != null && t.energy <= CAMP_READY_ENERGY ? t.energy : null;
}

/** 휴식 없이 체력을 채워 두는 턴인데 체력에 여유가 있으면 그 체력. 휴식이 없는 시나리오에만 있다 */
export function refillEnergy(i: AdviceInput): number | null {
  const t = freeTurn(i);
  if (t?.energy == null || !within(styleOf(i.scenarioId)?.refill ?? [], t.turn)) return null;
  return t.energy <= CAMP_READY_ENERGY ? t.energy : null;
}

const LOW_MOODS: readonly (Mood | null)[] = ['bad', 'worst'];
export const isLowMood = (mood: Mood | null) => LOW_MOODS.includes(mood);
/** 의욕이 보통보다 낮음. 7~8월에는 외출이 없을 수 있어, 합숙을 아는 시나리오에서만 휴식으로 권한다. 합숙인 파이널즈도 휴식이다 */
export function lowMood(i: AdviceInput): { mood: Mood; camp: boolean } | null {
  const t = restTurn(i);
  if (!t?.mood || !isLowMood(t.mood)) return null;
  const unsure = inCampMonths(t.turn) && !styleOf(i.scenarioId)?.camp;
  return unsure ? null : { mood: t.mood, camp: inCamp(i) };
}

/** 목표 스탯을 쓰는 육성인지: 목표의 주자를 키우는 본육성 */
export const usesTargets = (
  i: Pick<AdviceInput, 'targetStats' | 'runnerCardId' | 'trainee' | 'factorRun'>,
): boolean => !i.factorRun && !!i.targetStats && !!i.runnerCardId && i.trainee === i.runnerCardId;

/**
 * 공략의 목표에 모자란 스탯(많이 모자란 순). 목표 스탯은 끝날 때의 값이라 모자란 양과 순서만 내고, 앞으로 꼭 들어올 것(`comingStat`)은 뺀다. 목표가
 * 상한보다 높으면 상한까지만 모자란 것으로 센다(T31). 목표의 주자를 키울 때만 쓰고 인자작에는 쓰지 않는다. 목표가 있는 스탯을 하나라도 못 읽었으면 순서를 알 수 없어 null
 */
export function shortfalls(
  i: Pick<AdviceInput, 'turn' | 'targetStats' | 'runnerCardId' | 'trainee' | 'factorRun'> & {
    scenarioId?: string | null;
  },
): StatGap[] | null {
  if (!i.turn || !i.targetStats || !usesTargets(i)) return null;
  const gaps: StatGap[] = [];
  const room = statRoom(i.turn);
  for (const [k, stat] of STAT_KEYS.entries()) {
    const target = i.targetStats[stat];
    if (target == null) continue;
    const value = i.turn.stats[k];
    if (value == null) return null;
    const cap = room[k] == null ? Infinity : value + room[k];
    const until = Math.min(target, cap);
    const coming = comingStat(i.scenarioId, i.turn.turn, until);
    const gap = until - value - coming;
    if (gap > 0) gaps.push({ stat, value, target, gap, coming, ...(cap < target ? { cap } : {}) });
  }
  return gaps.sort((a, b) => b.gap - a.gap);
}

/** 목표에 가장 모자란 스탯과 그다음 */
export const statGap: AdviceRule = (i) => {
  const [first, second] = shortfalls(i) ?? [];
  return first ? { kind: 'stat-gap', first, second: second ?? null } : null;
};

export const isKey = (i: Pick<AdviceInput, 'gradeOf'>, id: string) => {
  const g = i.gradeOf(id);
  return g === 'required' || g === 'core';
};

/** 지금 Pt로 함께 살 수 있는 핵심 스킬(필수 먼저, 싼 것 먼저). 애매하게 읽은 힌트는 뺀다 */
function affordable(i: AdviceInput): HintRow[] {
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
  return picked.filter((r) => !picked.some((x) => tiers.lower(x.skillId).includes(r.skillId)));
}

/** 상태 할인의 가장 큰 값(수완가, %). 지금 할인을 받는지는 읽지 못한다 */
const MAX_DISCOUNT = 10;

/**
 * 힌트를 받고 아직 안 배운 필수·핵심 스킬(인자작이면 뺀 것과 불리한 것 말고 모두)을 다 사는 데 모자란 Pt. 모자라지 않으면 0.
 * 상태 할인을 가장 크게 받는다고 보아 적어도 이만큼 모자라다. 비용이나 Pt를 하나라도 모르면 null이다. 힌트를 못 받은 스킬과 애매하게 읽은 힌트는 넣지 않는다
 */
export function pointGap(
  i: Pick<AdviceInput, 'state' | 'skills' | 'gradeOf' | 'factorRun' | 'excluded'> & {
    tiers: BudgetSkills | null;
    skillPt: number | null | undefined;
    /** 앞으로 꼭 들어올 Pt(`comingPt`). 이것까지 쓰고도 모자란 만큼만 낸다 */
    coming?: number;
  },
): number | null {
  const { tiers, skillPt, coming = 0 } = i;
  if (skillPt == null || !tiers) return null;
  const owned = learnedSkills(i.state, tiers);
  const wanted = (id: string) => {
    if (!i.factorRun) return isKey(i, id);
    const s = tiers.byId(id);
    return !!s && s.harm !== 'penalty' && !s.name.endsWith('×') && !i.excluded?.has(id);
  };
  let need = 0;
  for (;;) {
    // 상위 단계의 비용에는 아직 안 산 하위 단계가 들어 있어, 하나를 셀 때마다 다시 센다
    const next = hintRows(i.state, i.skills, {
      tiers,
      owned: [...owned],
      discount: MAX_DISCOUNT,
    }).find((r) => r.hintLv > 0 && !r.uncertain && !owned.has(r.skillId) && wanted(r.skillId));
    if (!next) return Math.max(0, need - skillPt - coming);
    if (next.cost == null) return null;
    need += next.cost;
    for (const id of [next.skillId, ...tiers.lower(next.skillId)]) owned.add(id);
  }
}

/** 진화한 스킬의 진화 전 스킬(하위 단계까지)을 뺀다 */
function withoutEvolved(learned: ReadonlySet<string>, tiers: BudgetSkills): Set<string> {
  const bases = [...learned].flatMap((id) => tiers.byId(id)?.evolvesFrom?.skillId ?? []);
  const drop = new Set(bases.flatMap((id) => [id, ...tiers.lower(id)]));
  return new Set([...learned].filter((id) => !drop.has(id)));
}

const buy = (i: AdviceInput, ending: boolean): Advice | null => {
  const rows = affordable(i);
  if (!rows.length) return null;
  const names = rows.map((r) => r.name);
  const all = { kind: 'buy-skills', skillPt: i.turn!.skillPt!, names, ending } as const;
  // 파이널즈에는 훈련이 거의 남지 않아 먼저 배울 까닭이 없다
  if (ending || !i.skillBonus?.cards.length) return all;
  const { cards } = i.skillBonus;
  const tiers = i.tiers!;
  const learned = learnedSkills(i.state, tiers);
  // Pt가 모자라 못 산 필수 스킬이 있으면 필수가 아닌 것을 먼저 사라고 하지 않는다
  const waiting = hintRows(i.state, i.skills, { tiers, owned: [...learned] }).some(
    (r) =>
      i.gradeOf(r.skillId) === 'required' &&
      r.hintLv > 0 &&
      !learned.has(r.skillId) &&
      !rows.some((x) => [x.skillId, ...tiers.lower(x.skillId)].includes(r.skillId)),
  );
  const early = skillBonusFor(
    i.skillBonus,
    rows.map((r) => r.skillId).filter((id) => !waiting || i.gradeOf(id) === 'required'),
    withoutEvolved(learned, tiers),
    (id) => purchaseLower(tiers, id),
  );
  if (!early) return { ...all, bonusCards: [...cards] };
  const { card, skillIds } = early;
  // 이어받은 육성에서는 그 전에 배운 스킬이 더 있을 수 있다
  const count = early.learned && {
    ...early.learned,
    more: early.learned.more || joinedAt(i.state) != null,
  };
  const first = rows.filter((r) => skillIds.includes(r.skillId)).map((r) => r.name);
  return { ...all, bonusCards: [...cards], early: { card, names: first, learned: count } };
};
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
