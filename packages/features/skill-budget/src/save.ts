/** 화면에서 store를 고칠 때 쓰는 저장(실패 알림 포함) */
import { toast } from '@uma/ui';
import { updateState } from './actions.ts';
import { m } from './messages.ts';
import { budgetState } from './state.ts';
import type { BudgetState } from './store.ts';
import { inRun } from './sync-model.ts';

type Change = (s: BudgetState) => BudgetState;

/** 모든 육성에 함께 쓰는 것(할인·균형·백업 복원)을 저장한다. 실패하면 알리고 false(그때는 성공 알림을 띄우지 않는다) */
export const save = (fn: Change): Promise<boolean> => report(updateState(fn));

/** 화면이 보이는 계획의 육성(잇지 않았으면 null) */
export const shownRun = (): string | null => budgetState.value.value.link?.activeId ?? null;

/** 육성마다 따로인 것(후보·보유 Pt)을 고친다. run = 고치기 시작할 때 보이던 육성. 그사이 바뀌어도 그 육성만 고친다 */
export const updatePlan = (fn: Change, run = shownRun(), exact = false): Promise<void> =>
  updateState((s) => inRun(s, run, fn, exact));

/** updatePlan. 실패하면 알리고 false */
export const savePlan = (...args: Parameters<typeof updatePlan>): Promise<boolean> =>
  report(updatePlan(...args));

function report(saving: Promise<void>): Promise<boolean> {
  return saving.then(
    () => true,
    () => (toast.error(m.saveFailed), false),
  );
}
