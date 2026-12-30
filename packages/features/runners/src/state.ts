/** 저장 상태와, 화면이 쓰는 분석 값 */
import { useEffect, useState } from 'preact/hooks';
import {
  analyzeRunner,
  guideRequiredIds,
  runnerGuideOf,
  type RunnerAnalysis,
} from '@uma/domain/runner-analysis';
import { persisted } from '@uma/runtime';
import type { Course, GuideFile } from '@uma/schema/data';
import type { GoalProfile } from '@uma/schema/goal';
import type { GuideTargets } from '@uma/domain/guides';
import { loadCourse, loadGuides, type RunnersData } from './data.ts';
import { toInput } from './model.ts';
import { runnersStore, type Runner } from './store.ts';

export const runnersState = persisted(runnersStore);

/** 한 목표로 주자를 점검하는 데 필요한 것 */
export interface CheckContext {
  data: RunnersData;
  profile: GoalProfile;
  targets: GuideTargets | null;
  /** 목표 대회의 공략. 목표의 주자와 다른 주자에게 맞는 목록을 고른다 */
  guides: readonly GuideFile[];
  course: Course | null;
}

export function analyze(runner: Runner, ctx: CheckContext): RunnerAnalysis {
  return analyzeRunner(toInput(runner), {
    profile: ctx.profile,
    index: ctx.data.index,
    details: ctx.data.details,
    card: (runner.cardId && ctx.data.catalog.card(runner.cardId)) || null,
    course: ctx.course,
    targets: ctx.targets,
    guide: runnerGuideOf(ctx.guides, ctx.profile, runner.cardId),
    guideRequired: guideRequiredIds(ctx.guides, ctx.profile.goal),
  });
}

/** 열쇠가 바뀔 때마다 읽는다. 읽는 동안 undefined, 열쇠가 없으면 none */
function useKeyed<T>(key: string | null | undefined, load: (key: string) => Promise<T>, none: T) {
  const [loaded, setLoaded] = useState<{ key: string; value: T } | null>(null);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    void load(key).then((value) => alive && setLoaded({ key, value }));
    return () => {
      alive = false;
    };
  }, [key]);
  if (!key) return none;
  return loaded?.key === key ? loaded.value : undefined;
}

/** 목표 코스. 읽는 동안 undefined, 코스를 특정하지 못했거나 읽지 못하면 null */
export const useCourse = (courseKey: string | null | undefined): Course | null | undefined =>
  useKeyed<Course | null>(courseKey, loadCourse, null);

const NO_GUIDES: readonly GuideFile[] = [];
/** 목표 대회의 공략. 읽는 동안 undefined, 대회 목표가 아니거나 읽지 못하면 빈 목록 */
export const useGuides = (goal: GoalProfile['goal'] | undefined) =>
  useKeyed(
    goal?.target.kind === 'competition' ? goal.target.competitionId : null,
    loadGuides,
    NO_GUIDES,
  );
