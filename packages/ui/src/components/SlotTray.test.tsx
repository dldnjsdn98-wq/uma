// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { ActionBar } from './ActionBar.tsx';
import { ProgressBar } from './ProgressBar.tsx';
import { SlotTray, type TraySlot } from './SlotTray.tsx';

afterEach(cleanup);
const slots: (TraySlot | null)[] = [
  { type: 'speed', name: '키타산 블랙' },
  { type: 'group', caption: '대여' },
  null,
];

describe('SlotTray', () => {
  it('보기만 할 때: 칸마다 이름·유형을 읽고, 빈칸도 알린다', () => {
    render(<SlotTray label="본육성 덱" slots={slots} />);
    expect(screen.getByRole('group', { name: '본육성 덱' })).toBeTruthy();
    expect(screen.getAllByRole('img').map((e) => e.getAttribute('aria-label'))).toEqual([
      '키타산 블랙, 스피드',
      '그룹, 대여',
      '빈칸',
    ]);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('고를 때: 빈칸까지 누를 수 있고, 고른 칸을 알린다', () => {
    const onSelect = vi.fn();
    render(<SlotTray label="덱" slots={slots} selected={0} onSelect={onSelect} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    fireEvent.click(screen.getByRole('button', { name: '3번 빈칸' }));
    expect(onSelect).toHaveBeenCalledWith(2);
  });
});

describe('ActionBar', () => {
  it('있는 동안만 html에 표시를 남기고, 화면이 바뀌며 겹쳐도 지우지 않는다', () => {
    const html = document.documentElement;
    const first = render(<ActionBar>가</ActionBar>);
    const second = render(<ActionBar>나</ActionBar>);
    first.unmount();
    expect(html.hasAttribute('data-action-bar')).toBe(true);
    second.unmount();
    expect(html.hasAttribute('data-action-bar')).toBe(false);
    expect(html.style.getPropertyValue('--uma-action-bar-h')).toBe('');
  });
});

describe('ProgressBar', () => {
  it('이름이 글자가 아니어도(도움말이 붙은 이름) 스크린리더가 읽는다', () => {
    render(<ProgressBar label={<span>온존 라인</span>} value={40} />);
    expect(screen.getByRole('progressbar', { name: '온존 라인' })).toBeTruthy();
  });
});
