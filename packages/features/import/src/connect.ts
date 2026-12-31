/** 게임 화면·영상 연결: 겹친 연결 막기(D100) */
import { signal } from '@preact/signals';
import type { FrameSource } from '@uma/capture';
import { startLive } from './live-state.ts';

/** 연결하는 중(고르기·허락부터 인식 시작까지) */
export const connecting = signal(false);

/**
 * 소스를 받아 인식을 시작한다. 연결하는 중이면 요청하지 않는다('busy'): 안드로이드는 이미 켜진 공유를 그대로 돌려주는데,
 * 두 번째 연결이 첫 번째를 버리면서 육성 도우미까지 함께 쓰는 공유를 꺼 버린다. 이미 연결된 뒤의 호출은 소스를 바꾼다.
 * 사용자가 고르지 않았으면 'cancelled', 시작하지 못하면 오류를 올린다
 */
export async function connectWith(
  start: () => Promise<FrameSource | null>,
): Promise<'started' | 'cancelled' | 'busy'> {
  if (connecting.value) return 'busy';
  connecting.value = true;
  try {
    const src = await start();
    if (!src) return 'cancelled';
    await startLive(src);
    return 'started';
  } finally {
    connecting.value = false;
  }
}
