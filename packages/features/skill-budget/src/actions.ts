/**
 * 구입장 store 쓰기(화면·intent가 같이 쓴다).
 */
import type { IntentPayload, IntentResult } from '@uma/schema';
import { navigate } from '@uma/runtime';
import { loadData } from './data.ts';
import { applyImport } from './model.ts';
import { budgetState } from './state.ts';
import { applySnapshot, switchPlan } from './sync-model.ts';
import { isLate, noteStamp, readSnapshot, type Read } from './sync.ts';
import type { BudgetState } from './store.ts';

export const updateState = (fn: (s: BudgetState) => BudgetState) => budgetState.update(fn);

type Payload = IntentPayload<'skillBudget.importCandidates'>;
type Result = IntentResult<'skillBudget.importCandidates'>;

/**
 * 보낸 후보를 써도 되는지. 그사이 육성이나 내용이 바뀌었으면 통째로 버린다: 앞 육성의 힌트와 Pt가 지금 계획에 섞인다(B19).
 * 어느 때의 것인지 적지 않았으면 스냅숏이 늦은 것만 가린다.
 * 스냅숏을 읽지 못했으면 지금 연 육성을 모른다: 마지막으로 맞춘 육성의 것일 때만 쓴다
 */
function isFresh({ from }: Payload, snap: Read, s: BudgetState): boolean {
  if (snap === 'late') return false;
  if (!from) return true;
  if (snap === 'failed') {
    if (from.activeId !== s.link?.activeId || isLate(from)) return false;
    // 저장을 기다리는 앞의 것과 나중에 오는 앞의 답이 이것을 덮지 않게 한다
    noteStamp(from);
    return true;
  }
  return (
    from.activeId === snap.activeId &&
    from.generation === snap.generation &&
    from.revision === snap.revision
  );
}

/** intent skillBudget.importCandidates 처리(육성 도우미 → 구입 후보) */
export async function handleImport(payload: Payload): Promise<Result> {
  const { index } = await loadData();
  await budgetState.reload();
  const read = await readSnapshot();
  const snap = typeof read === 'string' ? null : read;
  let fresh = false;
  const nothing: Result = { added: 0, updated: 0, unknown: [] };
  let result = nothing;
  await budgetState.update((s) => {
    result = nothing;
    fresh = isFresh(payload, read, s);
    // 저장을 기다리는 사이 더 새 답이 왔으면 그것이 맞다
    if (snap && isLate(snap)) return s;
    // 연 육성의 계획에 넣는다
    let next = snap?.activeId ? switchPlan(s, snap.activeId) : s;
    if (fresh) {
      const r = applyImport(next, payload, index.byId);
      result = r.result;
      next = r.state;
    }
    return snap ? applySnapshot(next, snap, index.byId) : next;
  });
  // 넣은 것도 맞춘 것도 없다. 된 것처럼 끝내면 앞 계획을 새 추천으로 안다
  if (read === 'failed' && !fresh) throw new Error('지금 연 육성을 확인하지 못했어요');
  if (payload.open !== false) navigate('/skill-budget');
  return result;
}
