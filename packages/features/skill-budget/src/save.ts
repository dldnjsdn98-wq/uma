/** 화면에서 store를 고칠 때 쓰는 저장(실패 알림 포함) */
import { toast } from '@uma/ui';
import { updateState } from './actions.ts';
import { m } from './messages.ts';
import type { BudgetState } from './store.ts';
import { inRun, RunChangedError } from './sync-model.ts';

type Change = (s: BudgetState) => BudgetState;

/** 모든 육성에 함께 쓰는 것(할인·균형·백업 복원)을 저장한다. 실패하면 알리고 false(그때는 성공 알림을 띄우지 않는다) */
export const save = (fn: Change): Promise<boolean> =>
  updateState(fn).then(
    () => true,
    (e) => (toast.error(e instanceof RunChangedError ? m.runChanged : m.saveFailed), false),
  );

/** 육성마다 따로인 것(후보·보유 Pt)을 고친다. run = 그것을 고친 화면이 보이던 육성(잇지 않았으면 null). 그 육성의 계획만 고친다 */
export const savePlan = (run: string | null, fn: Change): Promise<boolean> =>
  save((s) => inRun(s, run, fn));
