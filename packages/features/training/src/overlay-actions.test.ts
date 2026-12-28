import { describe, expect, it } from 'vitest';
import { listenOverlayActions, postOverlayAction } from './overlay-actions.ts';

/** TRN-10: 데스크톱 오버레이 창 → 앱 창 [이 이벤트 저장](training 안 같은 출처 채널) */
describe('오버레이 동작 채널', () => {
  it('오버레이가 보낸 save-event·resume을 앱 창이 받고, 다른 메시지는 무시한다', async () => {
    const got: unknown[] = [];
    const off = listenOverlayActions((a) => got.push(a));
    expect(postOverlayAction({ type: 'save-event' })).toBe(true);
    expect(postOverlayAction({ type: 'resume' })).toBe(true);
    expect(postOverlayAction({ type: 'panel', action: 'deck-load' })).toBe(true);
    const ch = new BroadcastChannel('uma-training-actions');
    ch.postMessage({ type: 'something-else', text: '글자' });
    ch.postMessage({ type: 'panel', action: 3 });
    ch.close();
    await new Promise((r) => setTimeout(r, 30));
    off();
    expect(got).toEqual([
      { type: 'save-event' },
      { type: 'resume' },
      { type: 'panel', action: 'deck-load' },
    ]);
  });
});
