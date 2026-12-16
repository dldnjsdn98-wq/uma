// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/preact';
import { showStartupError } from './startup-error.tsx';

describe('시작 실패 화면', () => {
  it('흰 화면 대신 한 줄과 다시 시도 버튼을 보여 준다', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const reload = vi.fn();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    showStartupError(root, new Error('IndexedDB 열기 실패'), reload);
    expect(screen.getByText('앱을 시작하지 못했어요')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(reload).toHaveBeenCalledOnce();
    expect(err).toHaveBeenCalled();
  });
});
