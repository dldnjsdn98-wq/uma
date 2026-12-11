/**
 * 패널 쪽 구독: 앱이 `platform.overlay.publish(page, data)`로 보낸 값을 받는다(T15 오버레이의 subscribe로 넣는다).
 * 마지막 값이 있으면 구독할 때 바로 한 번 부른다.
 */
import type { OverlayPage } from '@uma/platform';

const latest = new Map<OverlayPage, unknown>();
const subs = new Map<OverlayPage, Set<(data: unknown) => void>>();

/** 패널 메시지 처리기가 'data'를 받으면 부른다 */
export function deliver(page: OverlayPage, data: unknown): void {
  latest.set(page, data);
  for (const cb of subs.get(page) ?? []) cb(data);
}

export function subscribePanel(page: OverlayPage, cb: (data: unknown) => void): () => void {
  let set = subs.get(page);
  if (!set) subs.set(page, (set = new Set()));
  set.add(cb);
  if (latest.has(page)) cb(latest.get(page));
  return () => void set.delete(cb);
}
