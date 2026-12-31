// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { THEMES } from '@uma/ui';
import { DiagnosticsSection } from './DiagnosticsSection.tsx';
import { DisplaySection } from './DisplaySection.tsx';
import { settingsStore } from './settings.ts';

afterEach(cleanup);
const value = settingsStore.defaults();

describe('설정 화면 구역', () => {
  it('테마가 하나뿐이면 고르는 칸이 없고, 둘 이상이면 나온다', () => {
    const view = render(<DisplaySection value={value} onChange={() => {}} />);
    expect(THEMES).toHaveLength(1);
    expect(screen.queryByRole('combobox', { name: '테마' })).toBeNull();
    view.unmount();

    const themes = THEMES as unknown as { id: string; name: string }[];
    themes.push({ ...themes[0]!, id: 'other', name: '다른 테마' });
    try {
      render(<DisplaySection value={value} onChange={() => {}} />);
      expect(screen.getByRole('combobox', { name: '테마' })).toBeTruthy();
    } finally {
      themes.pop();
    }
  });

  it('인식 진단은 저장값 showPreview를 그대로 쓴다', () => {
    const onChange = vi.fn();
    render(<DiagnosticsSection value={value} onChange={onChange} />);
    fireEvent.click(screen.getByRole('switch', { name: '인식 진단' }));
    expect(onChange).toHaveBeenCalledWith({ showPreview: true });
  });
});
