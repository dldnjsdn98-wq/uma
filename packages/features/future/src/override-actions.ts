/** 미래시 저장과 알림. 사용자 오버라이드(FUT-02·03)와 구매 일정(FUT-01)이 같이 쓴다 */
import { keyedStore } from '@uma/runtime';
import { toast } from '@uma/ui';
import { m } from './messages.ts';
import { futureOverridesStore, type FutureOverride } from './store.ts';

/** 저장이 끝나면 msg를 알리고 onDone을 부른다. 실패하면 실패만 알린다(드로어와 입력은 그대로 둔다) */
export function notifySaved(
  job: Promise<unknown>,
  msg: string,
  onDone?: () => void,
  tone: 'show' | 'success' = 'show',
): void {
  void job
    .then(() => {
      toast[tone](msg);
      onDone?.();
    })
    .catch(() => toast.error(m.actions.saveFailed));
}

/**
 * 고치기 저장: 바꾼 필드(patch)가 없으면 남아 있던 기록을 지우고, 있으면 edit을 저장한다.
 * edit에는 patch가 이미 들어 있어야 한다. 옛 id로 저장된 고치기(픽업 id 변경 전, existing)가 있으면 새로 만들지 않고 그 기록을 고친다.
 */
export function saveEdit(
  existing: FutureOverride | undefined,
  patch: object,
  edit: FutureOverride,
): Promise<unknown> {
  const store = keyedStore(futureOverridesStore);
  if (!Object.keys(patch).length) return existing ? store.delete(existing.id) : Promise.resolve();
  const id = existing?.id ?? edit.id;
  return store.put(id, { ...edit, id });
}
