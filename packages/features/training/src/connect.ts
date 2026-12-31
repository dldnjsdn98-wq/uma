/** 게임 화면 연결 상태(D87): 겹친 연결 막기, 화면이 오지 않는지 보기 */
import { signal } from '@preact/signals';
import type { FrameSource } from '@uma/capture';
import { getPlatform } from '@uma/runtime';
import { toast } from '@uma/ui';
import { m } from './messages.ts';
import { live, startLive } from './state.ts';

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

/** 육성 도우미 화면 밖(타일·바로 가기)에서 게임 화면 연결. 창 고르기가 필요한 플랫폼에서는 기억한 창이 있을 때만 된다 */
export async function connectGame(): Promise<void> {
  const { capture } = getPlatform();
  if (!capture) return;
  try {
    await connectWith(() => capture.start());
  } catch {
    toast.error(m.live.failed);
  }
}
