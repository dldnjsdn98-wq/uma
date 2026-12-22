/** 테스트 전용: 대회 목표와 그 목표의 프로필을 실제 데이터로 만든다. */
import { buildGoalProfile } from '@uma/domain/goal';
import { buildSkillIndex } from '@uma/domain/skills';
import type { Goal, GoalPace } from '@uma/schema/goal';
import { competitionsFile, courseFiles, skillDetailsFile, skillIndexFile } from './load.ts';

export const skillsFile = skillIndexFile();
const detailsFile = skillDetailsFile();
export const index = buildSkillIndex(skillsFile, detailsFile);
export const details = new Map(detailsFile.items.map((d) => [d.id, d]));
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
