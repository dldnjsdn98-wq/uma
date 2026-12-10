/**
 * 패널 쪽 구독(T15 예고 계약의 `subscribeOverlay(page, cb)` 임시 구현). 앱이 `platform.overlay.publish(page, data)`로
 * 보낸 데이터를 받는다. 마지막 값이 있으면 바로 한 번 부른다. T15 병합 뒤 공용 정의로 바꾼다.
 */
const latest = new Map<string, unknown>();
const subs = new Map<string, Set<(data: unknown) => void>>();

/** 패널 메시지 처리기가 'data'를 받으면 부른다 */
export function deliver(page: string, data: unknown): void {
  latest.set(page, data);
  for (const cb of subs.get(page) ?? []) cb(data);
}

export function subscribeOverlay(page: string, cb: (data: unknown) => void): () => void {
  let set = subs.get(page);
  if (!set) subs.set(page, (set = new Set()));
  set.add(cb);
  if (latest.has(page)) cb(latest.get(page));
  return () => void set.delete(cb);
}
