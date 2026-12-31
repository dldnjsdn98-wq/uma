/**
 * 목표 주자의 고유·진화가 발동하려면 먼저 써야 하는 스킬(GOAL-03).
 * 이 스킬이 없으면 프로필이 인정한 고유·진화의 효과가 나오지 않는다.
 */
import type { SkillDetail } from '@uma/schema/data';
import { parseCondition } from '../conditions/index.ts';

type Group = Pick<SkillDetail['groups'][number], 'precondition' | 'condition'>;
type RunnerSkillKind = 'unique' | 'evolution';

/** 자기가 그 스킬을 쓴 뒤에만 맞는 조건. `is_exist_skill_id`는 다른 주자가 가져도 맞아 넣지 않는다 */
const USED_KEYS: ReadonlySet<string> = new Set([
  'is_used_skill_id',
  'is_used_skill_id_with_detail_one',
]);

/** 조건식의 모든 갈래(@)가 요구하는 스킬. 한 갈래라도 없이 맞으면 요구가 아니다 */
function requiredBy(expr: string): string[] {
  const branches = parseCondition(expr).branches.map((terms) =>
    terms.flatMap((t) =>
      t.kind === 'compare' && t.op === '==' && USED_KEYS.has(t.key) ? [String(t.value)] : [],
    ),
  );
  const [first = [], ...rest] = branches;
  return first.filter((id) => rest.every((b) => b.includes(id)));
}

/** 효과 하나(조건 묶음)가 요구하는 스킬 */
export const requiredSkills = (g: Group): string[] => [
  ...new Set([...requiredBy(g.precondition), ...requiredBy(g.condition)]),
];

/** 같은 스킬의 다른 효과가 먼저 발동해야 하는 효과인지(모든 갈래가 그럴 때) */
const follows = (g: Group): boolean =>
  parseCondition(g.condition).branches.every((terms) =>
    terms.some(
      (t) =>
        t.kind === 'compare' &&
        t.key === 'is_activate_other_skill_detail' &&
        t.op === '==' &&
        t.value === 1,
    ),
  );

/** 발동할 수 있는 효과. 스스로 시작하는 효과가 없으면 뒤따르는 효과도 나오지 않는다 */
const startable = (groups: readonly Group[]): readonly Group[] =>
  groups.every(follows) ? [] : groups;

export interface RunnerNeed {
  /** 이 스킬을 요구하는 고유·진화 스킬 */
  skillIds: string[];
  kinds: RunnerSkillKind[];
}

/** 필요한 스킬 id → 그것을 요구하는 고유·진화. groups는 이 대회·각질에서 발동할 수 있는 것만 넘긴다 */
export function runnerNeeds(
  skills: readonly { id: string; kind: RunnerSkillKind; groups: readonly Group[] }[],
): Map<string, RunnerNeed> {
  const out = new Map<string, RunnerNeed>();
  for (const s of skills)
    for (const id of new Set(startable(s.groups).flatMap(requiredSkills))) {
      const need = out.get(id) ?? { skillIds: [], kinds: [] };
      need.skillIds.push(s.id);
      if (!need.kinds.includes(s.kind)) need.kinds.push(s.kind);
      out.set(id, need);
    }
  return out;
}
