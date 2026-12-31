export type EndReason = 'stopped' | 'ended' | 'error';

type EndCb = (reason: EndReason) => void;

/**
 * 화면 공유가 끝났다는 소식을 두 길로 받는다: 네이티브 이벤트, 그리고 끝난 뒤의 nextFrame 답(fire).
 * 이벤트 구독이 붙기 전에 끝나도 다음 nextFrame에서 알 수 있다.
 */
export function captureEnd(listen: (cb: EndCb) => () => void) {
  const cbs = new Set<EndCb>();
  return {
    on(cb: EndCb): () => void {
      cbs.add(cb);
      const off = listen(cb);
      return () => {
        cbs.delete(cb);
        off();
      };
    },
    fire(reason: EndReason): void {
      for (const cb of [...cbs]) cb(reason);
    },
  };
}
