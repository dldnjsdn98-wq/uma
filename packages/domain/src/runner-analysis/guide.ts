/**
 * 목표의 주자와 다른 주자에게 맞는 공략 목록(RUN-03, T27 ③). 목표가 쓴 공략 파일 안에서만 고른다.
 * 고르는 규칙은 목표와 같다(guideTargetsFor): 그 주자의 전용 공략 → 각질 공통 → 다른 주자 칸의 그룹(각질) 목록
 */
import type { GuideFile, GuideGroup, GuideRunner } from '@uma/schema/data';
import type { GoalProfile, SkillValuation } from '@uma/schema/goal';
import { guideItems, guideTargetsFor } from '../guides/index.ts';
import type { RunnerGuide } from './types.ts';

/** 분류 참조("힐 스킬")를 펼칠 순서. 목표 프로필은 공략 순서라 공략을 반영하기 전처럼 가치순으로 되돌린다 */
const byScore = (skills: readonly SkillValuation[]) =>
  [...skills].sort((a, b) => b.score - a.score);

/** 이 주자의 목록. 목표가 공략을 쓰지 않거나, 같은 주자이거나, 목표와 같은 목록을 쓰면 null(목표의 등급 그대로) */
export function runnerGuideOf(
  guides: readonly GuideFile[],
  profile: GoalProfile,
  cardId: string | null,
): RunnerGuide | null {
  const { goal, guide: used } = profile;
  const file = guides.find((g) => g.key === used?.guideKey);
  if (!used || !file || !cardId || cardId === goal.runnerCardId) return null;
  const targets = guideTargetsFor(
    [file],
    { target: goal.target, pace: goal.pace, runnerCardId: cardId },
    { profile: { course: profile.course, skills: byScore(profile.skills), guide: null } },
  );
  if (!targets) return null;
  const items = guideItems([file]);
  /** 우선순위를 정한 곳: 주자 칸의 우선순위 또는 그룹의 목록 */
  const sourceOf = (itemId: string): GuideRunner | GuideGroup | undefined => {
    const item = items.find((i) => i.id === itemId);
    if (item) return item.runner?.priority.length ? item.runner : item.group;
    return items.find((i) => `${file.key}:group-${i.group.id}` === itemId)?.group;
  };
  if (sourceOf(used.itemId) === sourceOf(targets.itemId)) return null;
  const own = items.some((i) => i.id === targets.itemId && i.runner?.cardId === cardId);
  const { prioritizedSkillIds: skillIds } = targets;
  return { kind: own ? 'own' : skillIds.length > 0 ? 'common' : 'none', skillIds };
}

/** 목표와 같은 대회·각질 공략들의 필수 스킬. [목표로 쓰기]가 목표의 필수에 넣는 것이다 */
export function guideRequiredIds(
  guides: readonly GuideFile[],
  { target, pace }: Pick<GoalProfile['goal'], 'target' | 'pace'>,
): string[] {
  if (target.kind !== 'competition') return [];
  return guides
    .filter((g) => g.eventId === target.competitionId)
    .flatMap((g) => g.groups.filter((x) => x.pace === pace))
    .flatMap((x) => x.required.flatMap((s) => s.id ?? []));
}
