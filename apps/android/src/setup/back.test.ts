// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { goBack } from './back.ts';

afterEach(() => {
  vi.useRealTimers();
  history.replaceState(null, '', '#/');
});

describe('폰 준비 화면에서 뒤로(D476)', () => {
  it('설정에서 열었으면 설정으로 돌아간 뒤에 닫는다', async () => {
    location.hash = '#/settings';
    location.hash = '#/android-setup';
    await goBack();
    expect(location.hash).toBe('#/settings');
  });

  it('돌아갈 화면이 없어도 멈추지 않는다', async () => {
    vi.useFakeTimers();
    const back = vi.spyOn(history, 'back').mockImplementation(() => {});
    const done = vi.fn();
    void goBack().then(done);
    await vi.advanceTimersByTimeAsync(1000);
    expect(done).toHaveBeenCalledTimes(1);
    back.mockRestore();
  });
});
