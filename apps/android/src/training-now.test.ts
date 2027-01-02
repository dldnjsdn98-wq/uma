import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AWAY_MS, trainingNow } from './training-now.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const start = () => {
  const t = trainingNow();
  t.helper(true);
  t.screen('training-event');
  return t;
};

describe('지금 육성 화면인지', () => {
  it('육성 중 이벤트의 창이 인자 화면으로 잘못 읽혀도 육성으로 둔다(D469)', () => {
    const t = start();
    vi.advanceTimersByTime(60_000);
    t.screen('factor-detail');
    expect(t.now.value).toBe(true);
    // 창을 오래 보며 판별이 오가도 같다
    for (let i = 0; i < 20; i++) {
      vi.advanceTimersByTime(20_000);
      t.screen('other');
      vi.advanceTimersByTime(400);
      t.screen('factor-detail');
    }
    expect(t.now.value).toBe(true);
    t.screen('training-event');
    expect(t.now.value).toBe(true);
  });

  it('육성을 나가 다른 화면을 지나서 인자 화면을 보면 나간 것이다', () => {
    const t = start();
    t.screen('other');
    vi.advanceTimersByTime(AWAY_MS);
    t.screen('factor-detail');
    expect(t.now.value).toBe(false);
  });

  it('일시 정지한 동안에 나갔을 수도 있다', () => {
    const t = start();
    t.screen(null);
    vi.advanceTimersByTime(AWAY_MS);
    t.screen('factor-detail');
    expect(t.now.value).toBe(false);
  });

  it('육성으로 돌아오면 지나온 시간을 다시 센다', () => {
    const t = start();
    t.screen('other');
    vi.advanceTimersByTime(AWAY_MS * 5);
    t.screen('training-event');
    t.screen('factor-detail');
    expect(t.now.value).toBe(true);
  });

  it('모르는 화면이 아무리 이어져도 그것만으로는 나갔다고 보지 않는다(D470)', () => {
    const t = start();
    t.screen('other');
    vi.advanceTimersByTime(30 * 60_000);
    expect(t.now.value).toBe(true);
  });

  it.each(['owned-cards', 'support-list', 'factor-reroll'] as const)(
    '%s은 육성 중에 나오지 않는다: 바로 나간 것이다',
    (kind) => {
      const t = start();
      t.screen(kind);
      expect(t.now.value).toBe(false);
    },
  );

  it('육성 끝의 인자획득 화면은 육성의 마지막 화면이다(D504)', () => {
    const t = trainingNow();
    t.helper(true);
    t.screen('factor-result');
    expect(t.now.value).toBe(true);
  });

  it('연결을 끊으면 잊는다: 다시 연결해 모르는 화면부터 읽어도 앞의 육성으로 보지 않는다', () => {
    const t = start();
    t.reset();
    t.screen('other');
    expect(t.now.value).toBe(false);
  });
});
