import { afterEach, describe, expect, it, vi } from 'vitest';
import { yieldTask } from './orb.ts';

afterEach(() => {
  vi.useRealTimers();
});

describe('yieldTask', () => {
  it('타이머가 묶여도(숨은 페이지) 양보가 끝난다: setTimeout이 아니라 메시지로 깨운다', async () => {
    const realSetTimeout = globalThis.setTimeout;
    // 타이머를 멈춰 둔다(시간을 흘려 보내지 않음) — setTimeout 기반이면 끝나지 않는다
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval'] });
    let done = false;
    void yieldTask().then(() => (done = true));
    await new Promise((r) => realSetTimeout(r, 50));
    expect(done).toBe(true);
  });
});
