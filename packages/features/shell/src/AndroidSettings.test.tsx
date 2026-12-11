// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { ANDROID_SETUP_HASH, createWebPlatform, type Platform } from '@uma/platform';
import { AndroidSettings } from './AndroidSettings.tsx';

afterEach(() => {
  cleanup();
  location.hash = '';
});

describe('AndroidSettings', () => {
  it('안드로이드가 아니면 그리지 않는다', () => {
    const { container } = render(<AndroidSettings platform={createWebPlatform()} />);
    expect(container.innerHTML).toBe('');
  });

  it('안드로이드: [열기]로 폰 준비 화면 주소로 간다', () => {
    const platform = { ...createWebPlatform(), kind: 'android' } as Platform;
    render(<AndroidSettings platform={platform} />);
    expect(screen.getByText('폰 준비')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '열기' }));
    expect(location.hash).toBe(ANDROID_SETUP_HASH);
  });
});
