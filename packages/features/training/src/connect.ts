/** 게임 화면 연결 상태(D87): 겹친 연결 막기, 화면이 오지 않는지 보기 */
import { signal } from '@preact/signals';
import type { FrameSource } from '@uma/capture';
import { getPlatform, navigate } from '@uma/runtime';
import { desktopOverlay } from './desktop-overlay.ts';
import { live, startLive, stopLive } from './state.ts';

/** 연결하는 중(고르기·허락부터 인식 시작까지) */
export const connecting = signal(false);

/**
 * 소스를 받아 인식을 시작한다. 연결하는 중이거나 이미 연결돼 있으면 하지 않는다: 안드로이드는 이미 켜진 공유를 그대로 돌려주는데,
 * 새 연결이 앞의 연결을 정리하면서 둘이 함께 쓰는 공유를 꺼 버린다
 */
export async function connectWith(
  start: () => Promise<FrameSource | null>,
): Promise<'connected' | 'cancelled' | 'busy'> {
  if (connecting.value || live.value) return 'busy';
  connecting.value = true;
  try {
    const src = await start();
    if (!src) return 'cancelled';
    await startLive(src);
    return 'connected';
  } finally {
    connecting.value = false;
  }
}

/** [다시 연결]을 처리하는 중. 이 동안의 끊김은 끊긴 것으로 보지 않는다(오버레이를 닫지 않는다) */
export const reconnecting = signal(false);

/** 오버레이의 [다시 연결]: 기억한 창에 다시 연결한다. 못 하면 앱 창을 띄워 창을 고르게 한다 */
export async function reconnect(): Promise<void> {
  const { capture, overlay } = getPlatform();
  if (!capture || connecting.value || reconnecting.value) return;
  reconnecting.value = true;
  let got: string;
  try {
    stopLive();
    got = await connectWith(() => capture.start());
  } catch {
    got = 'failed';
  } finally {
    reconnecting.value = false;
  }
  if (got === 'connected') return;
  navigate('/training');
  await desktopOverlay(overlay)?.showApp?.(true);
}
