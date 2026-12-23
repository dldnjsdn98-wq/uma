/** 저장 상태와, 화면이 쓰는 분석 값 */
import { useEffect, useState } from 'preact/hooks';
import { analyzeRunner, type RunnerAnalysis } from '@uma/domain/runner-analysis';
import { persisted } from '@uma/runtime';
import type { Course } from '@uma/schema/data';
import type { GoalProfile } from '@uma/schema/goal';
import type { GuideTargets } from '@uma/domain/guides';
import { loadCourse, type RunnersData } from './data.ts';
import { toInput } from './model.ts';
import { runnersStore, type Runner } from './store.ts';

export const runnersState = persisted(runnersStore);

/** 한 목표로 주자를 점검하는 데 필요한 것 */
export interface CheckContext {
  data: RunnersData;
  profile: GoalProfile;
  targets: GuideTargets | null;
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
  });
}

/** 목표 코스. 읽는 동안 undefined, 코스를 특정하지 못했거나 읽지 못하면 null */
export function useCourse(courseKey: string | null | undefined): Course | null | undefined {
  const [loaded, setLoaded] = useState<{ key: string; course: Course | null } | null>(null);
  useEffect(() => {
    if (!courseKey) return;
    let alive = true;
    void loadCourse(courseKey).then((course) => alive && setLoaded({ key: courseKey, course }));
    return () => {
      alive = false;
    };
  }, [courseKey]);
  if (!courseKey) return null;
  return loaded?.key === courseKey ? loaded.course : undefined;
}
