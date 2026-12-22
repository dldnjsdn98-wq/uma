// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import type { AndroidBridge } from '@uma/platform';
import { M } from './messages.ts';
import { SetupScreen } from './SetupScreen.tsx';

afterEach(cleanup);

/** 캡처 점검([시험] → [확인])까지 누른다 */
async function check(stats: { frames: number; black: number }) {
  const bridge = {
    device: {
      permissions: vi.fn(async () => ({
        notifications: true,
        overlay: true,
        batteryUnrestricted: true,
        manufacturer: 'google',
        sdkInt: 34,
      })),
    },
    overlay: { state: vi.fn(async () => ({ shown: false })) },
    capture: {
      start: vi.fn(async () => ({ started: true })),
      stop: vi.fn(async () => {}),
      stats: vi.fn(async () => ({ width: 720, height: 1600, ...stats })),
    },
  } as unknown as AndroidBridge;
  render(<SetupScreen bridge={bridge} onDone={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: M.test }));
  fireEvent.click(await screen.findByRole('button', { name: M.check }));
  await screen.findByRole('button', { name: M.test });
}

describe('캡처 점검', () => {
  it('검은 화면이면 뜻을 글자로 보여 준다(폰에서는 title을 볼 수 없다, D63)', async () => {
    await check({ frames: 8, black: 8 });
    expect(screen.getByText(M.captureBlack(8, 8))).toBeTruthy();
    expect(screen.getByText(M.captureBlackHelp)).toBeTruthy();
  });

  it('정상이면 그 설명이 없다', async () => {
    await check({ frames: 8, black: 0 });
    expect(screen.getByText(M.captureOk(720, 1600, 8))).toBeTruthy();
    expect(screen.queryByText(M.captureBlackHelp)).toBeNull();
  });
});
