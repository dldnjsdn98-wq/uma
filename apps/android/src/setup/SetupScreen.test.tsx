// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import type { AndroidBridge } from '@uma/platform';
import { M } from './messages.ts';
import { needsSetup } from './needs-setup.ts';
import { SetupScreen } from './SetupScreen.tsx';

afterEach(cleanup);

/** 캡처 점검([시험하기] → [결과 보기])까지 누른다 */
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
    expect(screen.getByText(M.captureBlack)).toBeTruthy();
    expect(screen.getByText(M.captureBlackNote(8, 8))).toBeTruthy();
  });

  it('정상이면 그 설명이 없다', async () => {
    await check({ frames: 8, black: 0 });
    expect(screen.getByText(M.captureOk)).toBeTruthy();
    expect(screen.getByText('8장 받았어요. 화면 720×1600')).toBeTruthy();
    expect(screen.queryByText(M.captureBlack)).toBeNull();
    expect(screen.queryByText(/막는 듯해요/)).toBeNull();
  });
});

describe('필수와 권장', () => {
  const show = (p: { notifications: boolean; overlay: boolean; batteryUnrestricted: boolean }) => {
    const onDone = vi.fn();
    const bridge = {
      device: { permissions: async () => ({ ...p, manufacturer: 'google', sdkInt: 34 }) },
      overlay: { state: async () => ({ shown: false }) },
    } as unknown as AndroidBridge;
    render(<SetupScreen bridge={bridge} onDone={onDone} />);
    return onDone;
  };
  const inGroup = (title: string) => within(screen.getByRole('region', { name: title }));

  it('남은 필수를 한 줄로 알리고, 줄을 필수·권장·시험으로 나눈다', async () => {
    show({ notifications: true, overlay: false, batteryUnrestricted: false });
    expect(await screen.findByText('필수 2개 중 1개를 허용했어요')).toBeTruthy();
    expect(inGroup(M.required).getByText(M.notifications)).toBeTruthy();
    expect(inGroup(M.required).getByText(M.overlay)).toBeTruthy();
    expect(inGroup(M.recommended).getByText(M.battery)).toBeTruthy();
    expect(inGroup(M.trial).getByText(M.capture)).toBeTruthy();
    expect(inGroup(M.trial).getByText(M.bubble)).toBeTruthy();
  });

  it('권장을 안 해도 필수는 완료이고 앱으로 넘어간다', async () => {
    const p = { notifications: true, overlay: true, batteryUnrestricted: false };
    const onDone = show(p);
    expect(await screen.findByText('필수 2개를 모두 허용했어요')).toBeTruthy();
    expect(needsSetup({ ...p, manufacturer: 'google', sdkInt: 34 })).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: M.openApp }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('제목과 큰 버튼은 남은 필수의 첫째를 말하고, 그대로 두고도 앱을 열 수 있다', async () => {
    const requestNotifications = vi.fn(async () => {});
    const requestPermission = vi.fn(async () => {});
    const p = { notifications: false, overlay: false, batteryUnrestricted: false };
    const onDone = vi.fn();
    const bridge = {
      device: {
        permissions: async () => ({ ...p, manufacturer: 'google', sdkInt: 34 }),
        requestNotifications: async () => {
          await requestNotifications();
          p.notifications = true;
        },
      },
      overlay: { state: async () => ({ shown: false }), requestPermission },
    } as unknown as AndroidBridge;
    render(<SetupScreen bridge={bridge} onDone={onDone} />);
    fireEvent.click(await screen.findByRole('button', { name: M.next.notifications }));
    expect(requestNotifications).toHaveBeenCalledTimes(1);
    fireEvent.click(await screen.findByRole('button', { name: M.next.overlay }));
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(M.title.overlay);
    fireEvent.click(screen.getByRole('button', { name: M.openApp }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('필수가 하나라도 빠지면 다음에 켤 때 다시 뜬다', () => {
    const p = { batteryUnrestricted: true, manufacturer: 'google', sdkInt: 34 };
    expect(needsSetup({ ...p, notifications: false, overlay: true })).toBe(true);
    expect(needsSetup({ ...p, notifications: true, overlay: false })).toBe(true);
  });
});
