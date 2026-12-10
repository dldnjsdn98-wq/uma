// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { createToaster, Toaster } from './Toast.tsx';

const messages = (t: ReturnType<typeof createToaster>) => t.visible.value.map((v) => v.message);

describe('토스트 큐', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('연속 호출해도 앞 타이머가 뒤 메시지를 지우지 않는다(현행 버그)', () => {
    const t = createToaster({ defaultDuration: 3000 });
    t.show('A');
    vi.advanceTimersByTime(2000);
    t.show('B');
    vi.advanceTimersByTime(1000); // A: 3초 경과
    expect(messages(t)).toEqual(['B']);
    vi.advanceTimersByTime(1999); // B: 2.999초
    expect(messages(t)).toEqual(['B']);
    vi.advanceTimersByTime(1);
    expect(messages(t)).toEqual([]);
  });

  it('최대 개수를 넘으면 기다렸다가 자리가 나면 나오고, 타이머는 보일 때 시작한다', () => {
    const t = createToaster({ max: 2, defaultDuration: 1000 });
    t.show('1');
    t.show('2');
    t.show('3');
    expect(messages(t)).toEqual(['1', '2']);
    vi.advanceTimersByTime(1000);
    expect(messages(t)).toEqual(['3']);
    vi.advanceTimersByTime(999);
    expect(messages(t)).toEqual(['3']);
    vi.advanceTimersByTime(1);
    expect(messages(t)).toEqual([]);
  });

  it('직접 닫으면 타이머도 정리되고 다음 것이 나온다', () => {
    const t = createToaster({ max: 1, defaultDuration: 1000 });
    const a = t.show('A');
    t.show('B');
    t.dismiss(a);
    expect(messages(t)).toEqual(['B']);
    vi.advanceTimersByTime(1000);
    expect(messages(t)).toEqual([]);
  });

  it('마우스를 올리면 멈추고 떼면 남은 시간만큼 더 보인다', () => {
    const t = createToaster({ defaultDuration: 1000 });
    const id = t.show('A');
    vi.advanceTimersByTime(600);
    t.pause(id);
    vi.advanceTimersByTime(5000);
    expect(messages(t)).toEqual(['A']);
    t.resume(id);
    vi.advanceTimersByTime(399);
    expect(messages(t)).toEqual(['A']);
    vi.advanceTimersByTime(1);
    expect(messages(t)).toEqual([]);
  });

  it('duration 0은 직접 닫을 때까지 남는다', () => {
    const t = createToaster();
    t.show('고정', { duration: 0 });
    vi.advanceTimersByTime(60_000);
    expect(messages(t)).toEqual(['고정']);
  });

  it('화면에 그리고 닫기 버튼으로 닫는다', () => {
    const t = createToaster();
    render(<Toaster toaster={t} />);
    act(() => {
      t.success('저장했습니다');
    });
    expect(screen.getByRole('status').textContent).toContain('저장했습니다');
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: '알림 닫기' }));
    });
    expect(screen.getByRole('status').textContent).not.toContain('저장했습니다');
  });
});
