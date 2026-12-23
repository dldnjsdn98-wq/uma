/** 완성 주자의 온존 판정(GOAL-06과 같은 계산). 입력이 모자라면 계산하지 않고 무엇이 없는지 알린다 */
import type { Course } from '@uma/schema/data';
import type { RecoveryTiming, StatKeyName } from '@uma/schema/goal';
import { GRADE_LABELS } from '../grades/index.ts';
import {
  simulateStamina,
  targetAptitudeKeys,
  toPace,
  valuationOf,
  type AptitudeGrade,
  type GroundCondition,
  type StaminaInput,
} from '../goal/index.ts';
import type { RunnerContext, RunnerInput, RunnerStamina, StaminaGap } from './types.ts';

/** 온존 계산 화면의 기본값과 같다: 절호조, 위치 잡기·내리막 기대값, 흥분과 디버프 없음 */
export const STAMINA_ASSUMPTIONS = {
  mood: 2,
  positionKeep: 'expected',
  downhill: 'expected',
  temptation: 'off',
} as const;

const STATS: readonly StatKeyName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];
const isCondition = (n: number | null): n is GroundCondition => n != null && n >= 1 && n <= 4;
const letter = (grade: number | undefined) =>
  (grade ? GRADE_LABELS[grade] || null : null) as AptitudeGrade | null;

const courseInput = (c: Course): StaminaInput['course'] => ({
  distance: c.length,
  ground: c.terrain,
  statThresholds: c.statThresholds,
  // 코스 데이터의 경사는 만분율, 계산 입력은 %
  slopes: c.slopes.map((s) => ({ start: s.start, end: s.end, grade: s.slope / 10000 })),
});

type Heals = Record<RecoveryTiming, string[]>;

/** 회복 스킬을 발동 시점별로 나눈다(이 목표에서 발동하는 것만) */
function healsOf({ profile }: Pick<RunnerContext, 'profile'>, ids: readonly string[]): Heals {
  const out: Heals = { before: [], inside: [], after: [] };
  for (const id of ids) {
    const v = valuationOf(profile, id);
    if (v?.suitable && v.recoveryPct > 0 && v.recoveryTiming) out[v.recoveryTiming].push(id);
  }
  return out;
}

export function runnerStamina(
  runner: RunnerInput,
  ctx: Pick<RunnerContext, 'profile' | 'course'>,
  ownedIds: readonly string[],
): RunnerStamina {
  const { profile, course } = ctx;
  const { stats } = runner;
  const keys = targetAptitudeKeys({ ...profile.race, pace: profile.goal.pace });
  const distance = letter(runner.aptitudes[keys.distance]);
  const style = letter(runner.aptitudes[keys.style]);
  const gaps: StaminaGap[] = [];
  if (!course) gaps.push('course');
  if (STATS.some((k) => stats[k] == null)) gaps.push('stats');
  if (!distance) gaps.push('distance');
  if (!style) gaps.push('style');
  if (gaps.length > 0) return { kind: 'missing', gaps };

  const heals = healsOf(ctx, ownedIds);
  const run = (ids: readonly string[]) => {
    const recoveries: Record<string, number> = {};
    for (const id of ids) {
      const rate = String(valuationOf(profile, id)!.recoveryPct);
      recoveries[rate] = (recoveries[rate] ?? 0) + 1;
    }
    return simulateStamina({
      ...STAMINA_ASSUMPTIONS,
      course: courseInput(course!),
      condition: isCondition(profile.race.condition) ? profile.race.condition : 1,
      pace: toPace(profile.goal.pace),
      stats: stats as Record<StatKeyName, number>,
      aptitude: { distance: distance!, style: style! },
      recoveries,
      mode: profile.recovery.conserveMode ?? 'normal',
    });
  };
  return {
    kind: 'result',
    result: run(heals.before),
    best: heals.inside.length > 0 ? run([...heals.before, ...heals.inside]) : null,
    heals,
  };
}
