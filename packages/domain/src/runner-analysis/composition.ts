/** 습득 스킬을 분야별로 나누고, 이 목표에서 발동하지 않는 스킬을 따로 모은다(RUN-02) */
import type { SkillCategory, SkillValuation } from '@uma/schema/goal';
import { valuationOf } from '../goal/index.ts';
import type {
  OwnedSkill,
  RunnerContext,
  SkillComposition,
  SkillGroup,
  TriggerNeed,
  UnusableReason,
} from './types.ts';

const groupOf = (c: SkillCategory): SkillGroup =>
  c === 'speed' || c === 'acceleration' || c === 'recovery' ? c : 'other';

function unusableReason(v: SkillValuation): UnusableReason | null {
  if (v.judgement.verdict === 'banned') return 'banned';
  if (v.suitable) return null;
  if (v.judgement.reason === 'penalty') return 'penalty';
  return v.judgement.verdict === 'ng' ? 'mismatch' : 'no-zone';
}

export function composeSkills(
  { profile }: Pick<RunnerContext, 'profile'>,
  ownedIds: readonly string[],
  needs: readonly TriggerNeed[],
): SkillComposition {
  const groups: Record<SkillGroup, OwnedSkill[]> = {
    speed: [],
    acceleration: [],
    recovery: [],
    other: [],
  };
  const unusable: { skillId: string; reason: UnusableReason }[] = [];
  const unknown: string[] = [];
  const rank = (id: string) => profile.index[id] ?? Infinity;
  for (const id of [...ownedIds].sort((a, b) => rank(a) - rank(b))) {
    const v = valuationOf(profile, id);
    if (!v) {
      unknown.push(id);
      continue;
    }
    const reason = unusableReason(v);
    if (reason) {
      unusable.push({ skillId: id, reason });
      continue;
    }
    groups[groupOf(v.category)].push({
      skillId: id,
      grade: v.grade,
      recoveryTiming: v.recoveryTiming ?? null,
      blockedBy: needs.filter((n) => !n.owned && n.forSkillIds.includes(id)).map((n) => n.skillId),
    });
  }
  return { groups, unusable, unknown };
}
