// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { ImportCard, isLiveStatus } from './ImportCard.tsx';

afterEach(cleanup);

const status = {
  running: true,
  paused: false,
  screen: '보유 우마무스메 목록',
  counts: { cards: 3, supports: 1, factors: 2 },
  frames: 17,
  diag: '원본 720×1680 → 게임 0,40 720×1640(0.4390)',
};

function setup() {
  let push: (d: unknown) => void = () => {};
  const onPause = vi.fn();
  render(
    <ImportCard
      subscribe={(cb) => {
        push = cb;
        return () => {};
      }}
      onPause={onPause}
    />,
  );
  return { push: (d: unknown) => act(() => push(d)), onPause };
}

describe('ImportCard', () => {
  it('인식 중이 아니면 그리지 않는다', () => {
    const { push } = setup();
    expect(screen.queryByText('가져오기')).toBeNull();
    push({ ...status, running: false });
    expect(screen.queryByText('가져오기')).toBeNull();
  });

  it('화면 종류·발견 수·진단을 보이고 [일시정지]를 넘긴다', () => {
    const { push, onPause } = setup();
    push(status);
    expect(screen.getByText('보유 우마무스메 목록')).toBeTruthy();
    expect(screen.getByText('우마무스메 3 · 서포트 1 · 인자 2')).toBeTruthy();
    expect(screen.getByText(status.diag)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '일시정지' }));
    expect(onPause).toHaveBeenCalledWith(true);
    expect(screen.queryByText(/재획득/)).toBeNull();
    push({ ...status, reroll: '재획득 인자 3 · 8/23줄' });
    expect(screen.getByText('재획득 인자 3 · 8/23줄')).toBeTruthy();
    push({ ...status, paused: true, diag: null });
    fireEvent.click(screen.getByRole('button', { name: '다시 시작' }));
    expect(onPause).toHaveBeenLastCalledWith(false);
    expect(screen.queryByText(status.diag)).toBeNull();
  });

  it('모양이 다른 값은 무시한다', () => {
    expect(isLiveStatus(status)).toBe(true);
    expect(isLiveStatus({ running: true })).toBe(false);
    expect(isLiveStatus(null)).toBe(false);
  });
});
