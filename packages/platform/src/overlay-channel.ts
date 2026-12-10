/**
 * 오버레이 내용 전달(데스크톱 T15): 앱 창과 오버레이 창은 같은 출처라 BroadcastChannel로 주고받는다.
 * 앱 창은 마지막 값을 기억했다가 오버레이가 'hello'를 보내면(새로 열림) 다시 보낸다.
 * 프레임·사진은 보내지 않는다(표시용 요약 값만).
 */
import type { OverlayPage } from './types.ts';

type Msg = { t: 'data'; data: unknown } | { t: 'hello' };

interface ChannelLike {
  postMessage(m: unknown): void;
  addEventListener(type: 'message', cb: (e: { data: unknown }) => void): void;
  removeEventListener(type: 'message', cb: (e: { data: unknown }) => void): void;
  close(): void;
}

export type ChannelFactory = (name: string) => ChannelLike;

const defaultFactory: ChannelFactory = (name) =>
  new BroadcastChannel(name) as unknown as ChannelLike;

const channelName = (page: OverlayPage) => `uma-overlay:${page}`;

const isMsg = (m: unknown): m is Msg =>
  !!m && typeof m === 'object' && ((m as Msg).t === 'data' || (m as Msg).t === 'hello');

/** 앱 창 쪽: 페이지별 마지막 값 기억 + hello에 응답 */
export function createOverlayPublisher(factory: ChannelFactory = defaultFactory) {
  const channels = new Map<OverlayPage, { ch: ChannelLike; last: unknown; has: boolean }>();
  const get = (page: OverlayPage) => {
    let c = channels.get(page);
    if (!c) {
      const ch = factory(channelName(page));
      const entry = { ch, last: undefined as unknown, has: false };
      ch.addEventListener('message', (e) => {
        if (isMsg(e.data) && e.data.t === 'hello' && entry.has)
          ch.postMessage({ t: 'data', data: entry.last } satisfies Msg);
      });
      channels.set(page, entry);
      c = entry;
    }
    return c;
  };
  return {
    publish(page: OverlayPage, data: unknown) {
      const c = get(page);
      c.last = data;
      c.has = true;
      c.ch.postMessage({ t: 'data', data } satisfies Msg);
    },
    close() {
      for (const c of channels.values()) c.ch.close();
      channels.clear();
    },
  };
}

/**
 * 오버레이 창 쪽: 앱 창이 보낸 내용을 받는다. 시작할 때 hello로 마지막 값을 요청한다.
 * 돌려준 함수로 끊는다.
 */
export function subscribeOverlay(
  page: OverlayPage,
  cb: (data: unknown) => void,
  factory: ChannelFactory = defaultFactory,
): () => void {
  const ch = factory(channelName(page));
  const listener = (e: { data: unknown }) => {
    if (isMsg(e.data) && e.data.t === 'data') cb(e.data.data);
  };
  ch.addEventListener('message', listener);
  ch.postMessage({ t: 'hello' } satisfies Msg);
  return () => {
    ch.removeEventListener('message', listener);
    ch.close();
  };
}
