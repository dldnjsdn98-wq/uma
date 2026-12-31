/**
 * 주자의 고유·진화가 요구하는 스킬(GOAL-03, D117)을 그 주자의 카드 기준으로 구한다.
 * 목표의 주자와 다른 카드여도 같은 규칙이다.
 */
import type { GoalProfile } from '@uma/schema/goal';
import { conditionContext } from '../conditions/index.ts';
import { liveGroups, skillZones, spanLength, toPace, valuationOf } from '../goal/index.ts';
import { runnerNeeds } from '../goal/runner-needs.ts';
import { raceContext } from '../race/index.ts';
import type { RunnerContext, TriggerNeed } from './types.ts';

/** 목표에서 제외했거나 쓸 수 없는 스킬은 순위가 없다. 그런 스킬은 요구로 보지 않는다 */
const usable = (profile: GoalProfile, id: string) => valuationOf(profile, id)?.rank != null;

export function triggerNeeds(
  { profile, index, details, card }: RunnerContext,
  owned: ReadonlySet<string>,
): TriggerNeed[] {
  if (!card) return [];
  const conditions = conditionContext(raceContext(profile.race), toPace(profile.goal.pace));
  const needs = runnerNeeds(
    [...card.skills.unique, ...card.skills.evolution].flatMap((id) => {
      const skill = index.byId(id);
      if (!skill) return [];
      return [
        {
          id,
          kind: skill.kind === 'evolution' ? ('evolution' as const) : ('unique' as const),
          groups: liveGroups(details.get(id)?.groups ?? [], conditions).filter(
            (g) => spanLength(skillZones([g], profile.course)) > 0,
          ),
        },
      ];
    }),
  );
  return [...needs].flatMap(([skillId, n]) =>
    usable(profile, skillId)
      ? // 조건은 그 스킬 자체를 쓴 뒤에만 맞는다. 상·하위 단계로 대신하지 않는다
        [{ skillId, kinds: n.kinds, forSkillIds: n.skillIds, owned: owned.has(skillId) }]
      : [],
  );
}
