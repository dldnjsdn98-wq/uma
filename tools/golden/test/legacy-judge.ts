/**
 * 테스트 전용: 새 조건 판정으로 현행(legacy compatibility) 동작을 재현한다.
 * 현행은 근간 거리 키에 오타가 있었고(is_basis_distance를 basis_distance로 읽음) 디버프·자기 페널티를 가려내지 않았다.
 */
import { conditionContext, judgeWithContext, type JudgeableSkill } from '@uma/domain/conditions';
import { eventRules } from '@uma/domain/event-rules';
import { raceContext, type RunningStyle } from '@uma/domain/race';
import type { CompetitionsFile } from '@uma/schema/data';

export function legacyJudge(comp: CompetitionsFile['items'][number], style: RunningStyle) {
  const { is_basis_distance, ...rest } = conditionContext(raceContext(comp), style);
  const ctx = { ...rest, basis_distance: is_basis_distance! };
  const rules = { ...eventRules(comp), banDebuffs: false };
  return (skill: JudgeableSkill) => judgeWithContext({ ...skill, harm: null }, ctx, rules);
}

/** 근간 거리 조건이 있는 스킬인가(현행 오타로 판정이 갈리는 스킬) */
export const usesBasisDistance = (skill: Pick<JudgeableSkill, 'conditionGroups'>) =>
  skill.conditionGroups.some((g) => /is_basis_distance/.test(g.precondition + g.condition));
