// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { HelpIcon, Tooltip } from './Tooltip.tsx';

/** jsdom은 배치를 하지 않는다. 대상은 왼쪽 끝 아이콘, 말풍선은 260×60으로 정해 준다 */
let anchorTop = 300;
/** `position: fixed`의 기준이 화면에서 어긋난 정도(조상에 transform이 있을 때) */
let shift = 0;
const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
function layout() {
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(390);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.getAttribute('role') !== 'tooltip') return rect(30, anchorTop, 18, 18);
    return rect(parseFloat(this.style.left) + shift, parseFloat(this.style.top) + shift, 260, 60);
  });
}
const tip = () => screen.getByRole('tooltip', { hidden: true });
const at = () => [tip().style.left, tip().style.top];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  anchorTop = 300;
  shift = 0;
});

describe('말풍선 자리', () => {
  it('HelpIcon: 왼쪽 끝에서도 화면 안에 열리고, 스크롤하면 대상을 따라간다', () => {
    layout();
    render(<HelpIcon>설명</HelpIcon>);
    fireEvent.click(screen.getByRole('button', { name: '도움말' }));
    expect(at()).toEqual(['8px', '234px']);
    anchorTop = 20; // 위로 스크롤해 위쪽에 자리가 없다
    fireEvent.scroll(document);
    expect(at()).toEqual(['8px', '44px']);
  });

  it('Tooltip도 같은 자리에 열린다', () => {
    layout();
    render(
      <Tooltip content="설명">
        <button>저장</button>
      </Tooltip>,
    );
    fireEvent.mouseEnter(screen.getByRole('button', { name: '저장' }).parentElement!);
    expect(at()).toEqual(['8px', '234px']);
  });

  it('fixed의 기준이 화면이 아니어도 그만큼 빼고 놓는다', () => {
    layout();
    shift = 16;
    render(<HelpIcon>설명</HelpIcon>);
    fireEvent.click(screen.getByRole('button', { name: '도움말' }));
    expect(at()).toEqual(['-8px', '218px']);
  });

  it('Popover API가 없으면 속성을 붙이지 않는다(붙이면 열린 뒤에도 숨어 있다)', () => {
    render(<HelpIcon>설명</HelpIcon>);
    fireEvent.click(screen.getByRole('button', { name: '도움말' }));
    expect(tip().hasAttribute('popover')).toBe(false);
    expect(screen.getByRole('tooltip').textContent).toBe('설명'); // hidden 없이 찾는다
  });

  it('브라우저에 Popover API가 있으면 맨 위 층에 띄우고, 닫으면 내린다', () => {
    const show = vi.fn();
    const hide = vi.fn();
    Object.assign(HTMLElement.prototype, { showPopover: show, hidePopover: hide });
    try {
      render(<HelpIcon>설명</HelpIcon>);
      const btn = screen.getByRole('button', { name: '도움말' });
      fireEvent.click(btn);
      expect(show).toHaveBeenCalledTimes(1);
      fireEvent.keyDown(btn, { key: 'Escape' });
      expect(hide).toHaveBeenCalledTimes(1);
      expect(tip().hidden).toBe(true);
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
      Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover');
    }
  });
});
