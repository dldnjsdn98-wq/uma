/**
 * 완성 주자 분석(RUN, T20): 주자 + 목표 프로필 → 갖춘 것과 모자란 것.
 * 화면과 저장소를 모르는 순수 함수다. 스킬 값을 더한 마신은 만들지 않는다(GOAL-03 합산 금지).
 */
import type { GoalProfile, StatKeyName } from '@uma/schema/goal';
import { buildChecks } from './checks.ts';
import { composeSkills } from './composition.ts';
import { missingSkills } from './missing.ts';
import { triggerNeeds } from './needs.ts';
import { normalizeOwned, ownedLookup } from './owned.ts';
import { runnerStamina } from './stamina.ts';
import type { RunnerAnalysis, RunnerContext, RunnerInput, StatRow } from './types.ts';

export * from './types.ts';
export { runnerGuideOf } from './guide.ts';
export { normalizeOwned } from './owned.ts';
export { STAMINA_ASSUMPTIONS } from './stamina.ts';

export const RUNNER_STATS: readonly StatKeyName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];

function statRows(
  runner: RunnerInput,
  profile: GoalProfile,
  targets: RunnerContext['targets'],
): StatRow[] {
  return RUNNER_STATS.map((key) => {
    const value = runner.stats[key];
    const target =
      targets?.stats[key] ?? (key === 'stamina' ? (targets?.staminaCut ?? null) : null);
    return {
      key,
      value,
      target,
      diff: value != null && target != null ? value - target : null,
      weight: profile.statProfile.weights[key],
    };
  });
}

/** 주자 하나를 현재 목표에 견준다. 목표나 주자가 바뀌면 다시 부른다 */
export function analyzeRunner(runner: RunnerInput, ctx: RunnerContext): RunnerAnalysis {
  const { profile, index, card } = ctx;
  const ownedIds = normalizeOwned(runner.skillIds, index);
  // 본체 고유는 카드를 고르면 들어온다. 그것만 있으면 아직 스킬을 넣지 않은 것이다
  const hasSkills = ownedIds.some((id) => !card?.skills.unique.includes(id));
  const needs = triggerNeeds(ctx, new Set(ownedIds));
  const { missing, coverage } = missingSkills(
    profile,
    index,
    card,
    needs,
    ownedLookup(ownedIds, card, index),
    ctx.guide ?? null,
  );
  const stats = statRows(runner, profile, ctx.targets);
  const stamina = runnerStamina(runner, ctx, ownedIds);
  return {
    goalId: profile.goal.id,
    hasSkills,
    checks: buildChecks(runner, ctx, {
      ownedIds,
      hasSkills,
      needs,
      required: coverage.required,
      stats,
      stamina,
    }),
    missing,
    coverage,
    guideKind: ctx.guide?.kind ?? null,
    skills: composeSkills(ctx, ownedIds, needs),
    stats,
    stamina,
  };
}
