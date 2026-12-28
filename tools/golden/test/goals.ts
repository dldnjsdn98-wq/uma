/** 테스트 전용: 대회 목표와 그 목표의 프로필을 실제 데이터로 만든다. */
import { buildGoalProfile } from '@uma/domain/goal';
import { buildSkillIndex } from '@uma/domain/skills';
import type { Goal, GoalPace } from '@uma/schema/goal';
import type { JudgeableSkill } from '@uma/domain/conditions';
import {
  competitionsFile,
  courseFiles,
  readJson,
  skillDetailsFile,
  skillIndexFile,
} from './load.ts';

export const skillsFile = skillIndexFile();
const detailsFile = skillDetailsFile();
export const index = buildSkillIndex(skillsFile, detailsFile);
export const details = new Map(detailsFile.items.map((d) => [d.id, d]));
type Groups = JudgeableSkill['conditionGroups'];
/** 골든을 만든 때의 발동 조건. 한국 서버의 조정(D358) 뒤로 지금 데이터와 다른 스킬이 있다 */
const oldGroups = new Map(
  readJson<{
    skills: { id: number; conditions?: string[]; conditionGroups?: Partial<Groups[number]>[] }[];
  }>('legacy/dist/data/skills.json').skills.map((s): [string, Groups] => [
    String(s.id),
    s.conditionGroups?.length
      ? s.conditionGroups.map((g) => ({
          precondition: g.precondition ?? '',
          condition: g.condition ?? '',
        }))
      : (s.conditions ?? []).map((condition) => ({ precondition: '', condition })),
  ]),
);
/** 발동 조건만 골든을 만든 때로 되돌린 스킬 */
export const withOldConditions = <T extends JudgeableSkill>(skill: T): T => ({
  ...skill,
  conditionGroups: oldGroups.get(skill.id)!,
});

export const competitions = competitionsFile().items;
export const competitionById = new Map(competitions.map((c) => [c.id, c]));

/** 조정·균형 규칙이 없는 대회 목표 */
export const competitionGoal = (
  competitionId: string,
  pace: GoalPace,
  runnerCardId: string | null = null,
): Goal => ({
  id: competitionId,
  name: competitionId,
  target: { kind: 'competition', competitionId },
  pace,
  runnerCardId,
  adjustments: { required: [], excluded: [], weights: {} },
  balance: null,
  valuator: 'auto',
  createdAt: '',
  updatedAt: '',
});

/** 대회 코스의 수집 마신차까지 넣은 목표 프로필 */
export function profileFor(competitionId: string, pace: GoalPace, runnerCardId?: string) {
  const { courseKey } = competitionById.get(competitionId)!;
  return buildGoalProfile(competitionGoal(competitionId, pace, runnerCardId), {
    skills: index.all,
    details,
    competitions,
    ...courseFiles(courseKey),
  })!;
}
