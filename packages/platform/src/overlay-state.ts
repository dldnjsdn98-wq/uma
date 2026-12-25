import type { OverlayState } from './types.ts';

/**
 * 지금 상태를 한 번 알리고, 이어서 변화를 알린다. 늦게 온 첫 상태가 이미 받은 변화를 덮지 않고,
 * 구독을 끊은 뒤에는 알리지 않는다.
 */
export function watchOverlayState(
  subscribe: (cb: (s: OverlayState) => void) => () => void,
  current: () => Promise<OverlayState | null>,
  cb: (s: OverlayState) => void,
): () => void {
  let wantFirst = true;
  const off = subscribe((s) => {
    wantFirst = false;
    cb(s);
  });
  void current().then(
    (s) => {
      if (wantFirst && s) cb(s);
    },
    () => undefined,
  );
  return () => {
    wantFirst = false;
    off();
  };
}
