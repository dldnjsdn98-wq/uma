/**
 * 테스트 전용: 새 조건 판정으로 현행(legacy compatibility) 동작을 재현한다.
 * 현행은 근간 거리 키에 오타가 있었고(is_basis_distance를 basis_distance로 읽음) 디버프·자기 페널티를 가려내지 않았다.
 * 먼저 발동할 분기가 맞지 않는 스킬(D44)도 알아보지 못했다.
 */
import { conditionContext, judgeWithContext, type JudgeableSkill } from '@uma/domain/conditions';
import { eventRules } from '@uma/domain/event-rules';
import { raceContext, type RunningStyle } from '@uma/domain/race';
import type { CompetitionsFile } from '@uma/schema/data';

/**
 * 먼저 발동할 분기가 맞지 않으면 불일치로 보는 규칙(D44)만 끈다. 현행은 '같은 스킬의 다른 분기가 먼저 발동'
 * 조건을 뜻 없는 동적 조건으로 읽었으므로, 키를 판정이 모르는 이름으로 바꾼다.
 */
export const withoutFollowRule = <T extends Pick<JudgeableSkill, 'conditionGroups'>>(
  skill: T,
): T => {
  const hide = (expr: string) => expr.replaceAll('is_activate_other_skill_detail', 'other_detail');
  return {
    ...skill,
    conditionGroups: skill.conditionGroups.map((g) => ({
      precondition: hide(g.precondition),
      condition: hide(g.condition),
    })),
  };
};

export function legacyJudge(comp: CompetitionsFile['items'][number], style: RunningStyle) {
  const { is_basis_distance, ...rest } = conditionContext(raceContext(comp), style);
  const ctx = { ...rest, basis_distance: is_basis_distance! };
  const rules = { ...eventRules(comp), banDebuffs: false };
  return (skill: JudgeableSkill) =>
    judgeWithContext({ ...withoutFollowRule(skill), harm: null }, ctx, rules);
}

/** 근간 거리 조건이 있는 스킬인가(현행 오타로 판정이 갈리는 스킬) */
export const usesBasisDistance = (skill: Pick<JudgeableSkill, 'conditionGroups'>) =>
  skill.conditionGroups.some((g) => /is_basis_distance/.test(g.precondition + g.condition));
