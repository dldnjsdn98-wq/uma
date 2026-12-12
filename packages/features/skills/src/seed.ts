/**
 * 목표를 처음 볼 때 한 번, 도감의 기본 필수(base.required)를 그 목표의 필수에 넣는다(SKL-03 결정).
 * 앱 시작 때(FeatureModule.setup) 켜서, 도감 화면을 열지 않아도 새 목표가 같은 시작값을 갖는다.
 */
import { effect } from '@preact/signals';
import { goalList } from '@uma/feature-goal/selectors';
import { createLogger } from '@uma/core';
import { intents, persisted } from '@uma/runtime';
import { seedGoal } from './marks.ts';
import { activeGoalMarks } from './selectors.ts';
import { prefsStore } from './store.ts';

const log = createLogger('skills.seed');

export function startSeeding(): () => void {
  const prefs = persisted(prefsStore);
  const running = new Set<string>();
  return effect(() => {
    const goal = activeGoalMarks.value;
    if (!prefs.loaded.value || !goal || running.has(goal.goalId)) return;
    const live = goalList.value.map((g) => g.id);
    const plan = seedGoal(prefs.value.value, goal, live);
    if (!plan) return;
    running.add(goal.goalId);
    void (async () => {
      try {
        // 시드 표시를 먼저 저장해 두 번 넣지 않는다
        await prefs.update((cur) => seedGoal(cur, goal, live)?.next ?? cur);
        for (const skillId of plan.addRequired)
          await intents.send('goal.setSkillRequired', {
            goalId: goal.goalId,
            skillId,
            required: true,
          });
      } catch (e) {
        log.warn('목표 필수 시작값을 넣지 못했어요', e);
      } finally {
        running.delete(goal.goalId);
      }
    })();
  });
}
