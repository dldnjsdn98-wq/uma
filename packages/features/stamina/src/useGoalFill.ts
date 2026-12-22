import { useSignalEffect } from '@preact/signals';
import type { ReadonlySignal } from '@preact/signals';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import type { GoalProfile } from '@uma/schema/goal';
import { toast } from '@uma/ui';
import { m } from './messages.ts';
import { autoFillFromGoal, formFromGoal } from './model.ts';
import { pendingGoalFill } from './state.ts';
import type { StaminaForm } from './store.ts';

type SaveForm = (fn: (f: StaminaForm) => StaminaForm) => Promise<boolean>;

/**
 * 목표 값 채우기. 화면을 열면 목표의 코스·각질을 목표마다 한 번 자동으로 넣고,
 * 목표 화면에서 열었거나(intent) 돌려준 함수를 부르면 기준 스태미나·근성·온존 모드까지 넣는다.
 */
export function useGoalFill(
  loaded: ReadonlySignal<boolean>,
  current: () => StaminaForm,
  save: SaveForm,
): (p: GoalProfile) => Promise<void> {
  const fillAll = async (p: GoalProfile) => {
    let courseFilled = true;
    const ok = await save((f) => {
      const r = formFromGoal(f, p);
      courseFilled = r.courseFilled;
      return r.form;
    });
    if (!ok) return;
    if (courseFilled) toast.success(m.filled);
    else toast.show(m.filledNoCourse, { tone: 'warning' });
  };

  const autoFill = async (p: GoalProfile) => {
    let changed = false;
    const ok = await save((f) => {
      const next = autoFillFromGoal(f, p);
      changed = next != null && (next.courseKey !== f.courseKey || next.pace !== f.pace);
      return next ?? f;
    });
    if (ok && changed) toast.success(m.autoFilled);
  };

  useSignalEffect(() => {
    const p = activeGoalProfile.value;
    if (!p || !loaded.value) return;
    if (pendingGoalFill.value) {
      pendingGoalFill.value = false;
      void fillAll(p);
    } else if (autoFillFromGoal(current(), p)) void autoFill(p);
  });
  return fillAll;
}
