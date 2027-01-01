/**
 * 추천 행동(TRN-13, T21): 육성 상태 + 목표 → 이번 턴의 추천과 대안. 순수 함수.
 * 고르는 순서는 `turn-choice.ts`, 근거는 `rules.ts`·`trainings.ts`·`race.ts`, 기준 숫자와 출처는 `limits.ts`
 */
import { statRoom } from './caps.ts';
import { compareTrainings } from './compare.ts';
import { buyBeforeEnd, buySkills, keyEvents, shortfalls, statGap } from './rules.ts';
import { scenarioDeadline, styleOf } from './scenario.ts';
import { chooseTurn, type TurnAdvice } from './turn-choice.ts';
import type { Advice, AdviceGroup, AdviceInput } from './types.ts';

export { isKey, pointGap, shortfalls, usesTargets } from './rules.ts';
export * from './actions.ts';
export { statRoom } from './caps.ts';
export * from './choice-bond.ts';
export * from './compare.ts';
export { directorBond, type DirectorBond } from './director.ts';
export * from './inherit.ts';
export { hasOutingChoice, outingChoice } from './outing-choice.ts';
export { litTrainings, markComparison, pressedFacts } from './trainings.ts';
export { comingPt } from './fixed.ts';
export { raceAllowed } from './race.ts';
export { goalFans, knownFans, type KnownFans } from './fans.ts';
export { buildPlanChosen, islandLeft } from './scenarios/island.ts';
export { scenarioPlan, specialReady, STYLED_SCENARIOS, type ScenarioPlan } from './scenario.ts';
export {
  BOND_LAST_TURN,
  BOND_MIN,
  DIRT_FAN_MILESTONES,
  FAIL_ENERGY,
  FAN_MILESTONES,
  LOW_TRAINING_PT,
  OUTING_FROM_TURN,
  LAST_CAMP_FAIL,
  SAFE_FAIL,
  SPECIAL_FRIENDS,
} from './limits.ts';
export type { SkillBonusInput } from './skill-bonus.ts';
export { ADVICE_GROUPS, FACTOR_POINTS, TRAINING_POINTS } from './types.ts';
export type {
  Advice,
  AdviceGroup,
  AdviceInput,
  AdviceSupport,
  AdviceTurn,
  Aptitudes,
  FanMilestone,
  RaceChoice,
  EntryChoice,
  StatGap,
  TrainingMenuRead,
  SpecialGains,
  TrainingFacts,
  TrainingPoint,
  TurnChoice,
} from './types.ts';

export interface TurnPlan extends TurnAdvice {
  /** 추천보다 위에 둘 알림(파이널즈의 스킬 구입) */
  first: Advice | null;
  /** 추천·대안 아래에 둘 알림: 모자란 스탯(훈련을 견주기 전의 사실)과, 그 밖의 하나. 턴을 쓰는 행동이 아니다 */
  notes: Advice[];
  /** 추천에 쓴 시나리오 규칙의 id. 규칙이 없어 공통 순서면 null, 시나리오 추천을 껐으면 없음 */
  scenario?: string | null;
  /** 인자작의 순서로 골랐음 */
  factorRun?: true;
}

/**
 * 이번 턴의 추천과 대안, 알림. 끝난 육성이면 모두 null.
 * @param off 사용자가 끈 종류. 추천과 대안에서 모두 빠진다
 */
export function trainingAdvice(
  input: AdviceInput,
  off: ReadonlySet<AdviceGroup> = new Set(),
): TurnPlan {
  if (input.state.ended) return { first: null, pick: null, alt: null, notes: [] };
  const { pick, alt } = chooseTurn(input, off);
  const unlessOff = (group: AdviceGroup, make: () => Advice | null) =>
    off.has(group) ? null : make();
  // 이번에 채우는 훈련을 말했으면 되풀이하지 않는다
  const plan = [pick, alt].some((c) => c?.kind === 'training' && c.facts.plan != null);
  // 비교 표가 목표 칸을 보이면 모자란 스탯은 그것이 대신한다
  const table = off.has('compare')
    ? null
    : compareTrainings(
        input.menus ?? [],
        shortfalls(input),
        input.specialGains,
        statRoom(input.turn),
      );
  const filled = [...(table?.rows ?? []), ...(table?.special ? [table.special] : [])].some(
    (r) => r.status === 'read' && r.fill != null,
  );
  return {
    ...(off.has('scenario')
      ? {}
      : { scenario: styleOf(input.scenarioId) ? input.scenarioId : null }),
    ...(input.factorRun ? { factorRun: true as const } : {}),
    first: unlessOff('skills', () => buyBeforeEnd(input)),
    pick,
    alt,
    notes: [
      unlessOff('stats', () => (filled ? null : statGap(input))),
      unlessOff('scenario', () => (plan ? null : scenarioDeadline(input))) ??
        unlessOff('skills', () => buySkills(input)) ??
        unlessOff('events', () => keyEvents(input)),
    ].filter((a) => a != null),
  };
}
