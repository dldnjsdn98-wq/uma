// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startTodayClock, todayKst } from './today.ts';

describe('todayKst', () => {
  afterEach(() => vi.useRealTimers());

  it('절전에서 돌아와 화면이 보이거나 창이 포커스를 얻으면 날짜를 다시 읽는다', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date('2026-12-15T10:00:00+09:00'));
    const stop = startTodayClock();
    expect(todayKst.value).toBe('2026-12-15');

    // 타이머가 돌지 못한 채(절전) 시계만 하루 넘어감
    vi.setSystemTime(new Date('2026-12-16T09:00:00+09:00'));
    expect(todayKst.value).toBe('2026-12-15');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(todayKst.value).toBe('2026-12-16');

    vi.setSystemTime(new Date('2026-12-17T09:00:00+09:00'));
    window.dispatchEvent(new Event('focus'));
    expect(todayKst.value).toBe('2026-12-17');

    // 자정 타이머도 새로 걸려 다음 자정에 바뀐다
    vi.setSystemTime(new Date('2026-12-17T23:59:58+09:00'));
    window.dispatchEvent(new Event('focus'));
    vi.advanceTimersByTime(4000);
    expect(todayKst.value).toBe('2026-12-18');
    stop();
  });
});
