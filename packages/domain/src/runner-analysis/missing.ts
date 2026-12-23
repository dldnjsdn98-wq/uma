/** 목표의 필수·핵심 스킬 가운데 없는 것(RUN-03) */
import type { GoalProfile, SkillGrade, SkillValuation } from '@uma/schema/goal';
import { gradeSkill } from '../goal/grade.ts';
import type { SkillIndex } from '../skills/index.ts';
import type { OwnedLookup } from './owned.ts';
import type { Coverage, MissingSkill, RunnerCard, TriggerNeed } from './types.ts';

type Wanted = { v: SkillValuation; grade: 'required' | 'core'; trigger: boolean };

const has = (v: SkillValuation, code: SkillValuation['reasons'][number]['code']) =>
  v.reasons.some((r) => r.code === code);

/**
 * 이 주자에게 맞춘 등급. 목표의 주자와 다르면 목표 주자의 고유·진화는 빼고,
 * 그 주자 때문에 올라간 스킬은 원래 등급으로 되돌린다.
 */
function gradeFor(v: SkillValuation, profile: GoalProfile, sameRunner: boolean): SkillGrade {
  if (sameRunner) return v.grade;
  if (has(v, 'runner')) return 'none';
  if (!has(v, 'runner-trigger')) return v.grade;
  return gradeSkill(v, {
    required: has(v, 'required-user'),
    excluded: has(v, 'excluded'),
    hasGuide: (profile.guide?.skillCount ?? 0) > 0,
    recommended: has(v, 'guide'),
    runnerNeeds: false,
  });
}

function wantedSkills(
  profile: GoalProfile,
  index: SkillIndex,
  card: RunnerCard | null,
  needs: readonly TriggerNeed[],
): Wanted[] {
  const sameRunner = card != null && card.id === profile.goal.runnerCardId;
  const needed = new Set(needs.map((n) => n.skillId));
  return profile.skills.flatMap((v) => {
    const trigger = needed.has(v.skillId);
    const base = gradeFor(v, profile, sameRunner);
    const grade = trigger && base !== 'required' ? 'core' : base;
    if (grade !== 'required' && grade !== 'core') return [];
    // 한국에 나오지 않은 스킬은 챙길 수 없다(직접 필수로 정한 것은 남긴다)
    if (grade !== 'required' && !index.byId(v.skillId)?.localized) return [];
    return [{ v, grade, trigger }];
  });
}

const order = (s: MissingSkill) => (s.trigger ? 0 : s.grade === 'required' ? 1 : 2);

export function missingSkills(
  profile: GoalProfile,
  index: SkillIndex,
  card: RunnerCard | null,
  needs: readonly TriggerNeed[],
  owned: OwnedLookup,
): { missing: MissingSkill[]; coverage: { required: Coverage; core: Coverage } } {
  const coverage = { required: { have: 0, total: 0 }, core: { have: 0, total: 0 } };
  const missing: MissingSkill[] = [];
  const needOwned = new Map(needs.map((n) => [n.skillId, n.owned]));
  for (const { v, grade, trigger } of wantedSkills(profile, index, card, needs)) {
    const found = trigger
      ? { state: needOwned.get(v.skillId) ? ('have' as const) : ('absent' as const), lowerId: null }
      : owned.state(v.skillId);
    coverage[grade].total++;
    if (found.state === 'have') coverage[grade].have++;
    else missing.push({ skillId: v.skillId, grade, trigger, ...found, state: found.state });
  }
  const byId = new Map(missing.map((s) => [s.skillId, s]));
  const evolvedFrom = (id: string) => index.byId(id)?.evolvesFrom?.skillId;
  const branches = new Set<string>();
  const shown = missing.filter((s) => {
    if (s.trigger) return true;
    // 진화 스킬은 원래 스킬부터 있어야 한다. 원래 스킬도 없으면 그것만, 갈래가 여럿이면 앞의 것만 적는다
    const base = evolvedFrom(s.skillId);
    if (base) {
      if (byId.has(base) || branches.has(base)) return false;
      branches.add(base);
    }
    // 상위와 하위가 모두 없으면 상위만 적는다. 하위가 더 중요한 등급이면 둘 다 둔다
    return !index.upper(s.skillId).some((up) => {
      const higher = byId.get(up);
      return higher != null && order(higher) <= order(s);
    });
  });
  // sort는 순서를 지키므로 같은 등급 안에서는 목표 순위 그대로다
  return { missing: shown.sort((a, b) => order(a) - order(b)), coverage };
}
