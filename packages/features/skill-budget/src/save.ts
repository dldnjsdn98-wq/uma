/** 화면에서 store를 고칠 때 쓰는 저장(실패 알림 포함) */
import { toast } from '@uma/ui';
import { updateState } from './actions.ts';
import { m } from './messages.ts';
import type { BudgetState } from './store.ts';

/** 저장. 실패하면 알리고 false(그때는 성공 알림을 띄우지 않는다) */
export const save = (fn: (s: BudgetState) => BudgetState): Promise<boolean> =>
  updateState(fn).then(
    () => true,
    () => (toast.error(m.saveFailed), false),
  );
