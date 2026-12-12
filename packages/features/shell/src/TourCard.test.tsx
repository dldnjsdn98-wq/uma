// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { TOUR_STEPS } from './tour.ts';
import { TourCard } from './TourCard.tsx';

afterEach(cleanup);

describe('첫 실행 둘러보기(APP-05)', () => {
  it('3장을 차례로 넘기고, 장마다 화면을 열 수 있고, 마지막 장에서 끝낸다', () => {
    const onGo = vi.fn();
    const onDone = vi.fn();
    render(<TourCard onGo={onGo} onDone={onDone} />);
    expect(TOUR_STEPS).toHaveLength(3);

    expect(screen.getByRole('heading', { name: TOUR_STEPS[0]!.title })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '이전 장' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '목표 열기' }));
    expect(onGo).toHaveBeenCalledWith('/goal');

    fireEvent.click(screen.getByRole('button', { name: '다음 장' }));
    expect(screen.getByRole('heading', { name: TOUR_STEPS[1]!.title })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '이전 장' }));
    expect(screen.getByRole('heading', { name: TOUR_STEPS[0]!.title })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '다음 장' }));
    fireEvent.click(screen.getByRole('button', { name: '다음 장' }));
    expect(
      screen.getByRole('progressbar', { name: '둘러보기' }).getAttribute('aria-valuetext'),
    ).toBe('3장 중 3장');
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '시작하기' }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('닫기를 누르면 바로 끝낸다', () => {
    const onDone = vi.fn();
    render(<TourCard onGo={() => {}} onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: '둘러보기 닫기' }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
