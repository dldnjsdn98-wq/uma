// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { ANDROID_SETUP_HASH, createWebPlatform, type Platform } from '@uma/platform';
import { AndroidSettings } from './AndroidSettings.tsx';

afterEach(() => {
  cleanup();
  location.hash = '';
});

const android = { ...createWebPlatform(), kind: 'android' } as Platform;
const prefs = {
  bubbleAlert: 'expand' as const,
  bubbleCollapseSec: 0,
  skillOutlines: true,
  leaveOnConnect: true,
};

describe('AndroidSettings', () => {
  it('안드로이드가 아니면 그리지 않는다', () => {
    const { container } = render(
      <AndroidSettings platform={createWebPlatform()} value={prefs} onChange={() => {}} />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('안드로이드: [열기]로 폰 준비 화면 주소로 간다', () => {
    render(<AndroidSettings platform={android} value={prefs} onChange={() => {}} />);
    expect(screen.getByText('폰 준비')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '열기' }));
    expect(location.hash).toBe(ANDROID_SETUP_HASH);
  });

  it('이벤트 알림 방식을 고르고, 자동 펼침일 때만 자동 접힘 시간을 고른다', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <AndroidSettings platform={android} value={prefs} onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole('radio', { name: '진동' }));
    expect(onChange).toHaveBeenLastCalledWith({ bubbleAlert: 'vibrate' });
    const select = screen.getByLabelText('자동 접힘') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: '10' } });
    expect(onChange).toHaveBeenLastCalledWith({ bubbleCollapseSec: 10 });
    rerender(
      <AndroidSettings
        platform={android}
        value={{ ...prefs, bubbleAlert: 'badge', bubbleCollapseSec: 10 }}
        onChange={onChange}
      />,
    );
    expect(screen.queryByLabelText('자동 접힘')).toBeNull();
  });

  it('스킬 화면 테두리를 끄고 켠다(TRN-12)', () => {
    const onChange = vi.fn();
    render(<AndroidSettings platform={android} value={prefs} onChange={onChange} />);
    const toggle = screen.getByRole('switch', { name: '스킬 화면 테두리' });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenLastCalledWith({ skillOutlines: false });
  });

  it('연결하면 게임으로 가기를 끈다(T19b)', () => {
    const onChange = vi.fn();
    render(<AndroidSettings platform={android} value={prefs} onChange={onChange} />);
    fireEvent.click(screen.getByRole('switch', { name: '연결하면 게임으로 가기' }));
    expect(onChange).toHaveBeenLastCalledWith({ leaveOnConnect: false });
  });
});
