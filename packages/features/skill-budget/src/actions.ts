/**
 * 구입장 store 쓰기(화면·intent가 같이 쓴다).
 */
import type { IntentPayload, IntentResult } from '@uma/schema';
import { navigate } from '@uma/runtime';
import { loadData } from './data.ts';
import { applyImport } from './model.ts';
import { budgetState } from './state.ts';
import type { BudgetState } from './store.ts';

export const updateState = (fn: (s: BudgetState) => BudgetState) => budgetState.update(fn);

/** intent skillBudget.importCandidates 처리(육성 도우미 → 구입 후보) */
export async function handleImport(
  payload: IntentPayload<'skillBudget.importCandidates'>,
): Promise<IntentResult<'skillBudget.importCandidates'>> {
  const { index } = await loadData();
  await budgetState.reload();
  let result: IntentResult<'skillBudget.importCandidates'> = { added: 0, updated: 0, unknown: [] };
  await budgetState.update((s) => {
    const r = applyImport(s, payload, index.byId);
    result = r.result;
    return r.state;
  });
  if (payload.open !== false) navigate('/skill-budget');
  return result;
}
