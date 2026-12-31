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

describe('시험 캡처를 켠 채 나가면(D428)', () => {
  const open = async (
    over: Partial<Record<'start' | 'stop' | 'stats', () => Promise<unknown>>>,
  ) => {
    const order: string[] = [];
    const stop = vi.fn(over.stop ?? (async () => {}));
    const bridge = {
      device: {
        permissions: async () => ({
          notifications: true,
          overlay: true,
          batteryUnrestricted: true,
          manufacturer: 'google',
          sdkInt: 34,
        }),
      },
      overlay: { state: async () => ({ shown: false }) },
      capture: {
        start: over.start ?? (async () => ({ started: true })),
        stop: () => (order.push('stop'), stop()),
        stats: async () => ({ width: 720, height: 1600, frames: 8, black: 0 }),
      },
    } as unknown as AndroidBridge;
    const view = render(<SetupScreen bridge={bridge} onDone={() => order.push('done')} />);
    fireEvent.click(await screen.findByRole('button', { name: M.test }));
    return { order, stop, view };
  };
  const openApp = () => fireEvent.click(screen.getByRole('button', { name: M.openApp }));

  it('[앱 열기]는 캡처를 끄고 나서 연다', async () => {
    const { order } = await open({});
    await screen.findByRole('button', { name: M.check });
    openApp();
    await vi.waitFor(() => expect(order).toEqual(['stop', 'done']));
  });

  it('끄지 못해도 앱은 열린다', async () => {
    const { order } = await open({ stop: () => Promise.reject(new Error('x')) });
    await screen.findByRole('button', { name: M.check });
    openApp();
    await vi.waitFor(() => expect(order).toEqual(['stop', 'done']));
  });

  it('시작을 기다리는 중에 나가면 늦게 켜진 캡처도 끈다', async () => {
    let started: (v: { started: boolean }) => void = () => {};
    const { order } = await open({ start: () => new Promise((r) => (started = r)) });
    openApp();
    await vi.waitFor(() => expect(order).toEqual(['stop', 'done']));
    started({ started: true });
    await vi.waitFor(() => expect(order).toEqual(['stop', 'done', 'stop']));
  });

  it('화면이 사라져도 끄고, 이미 끈 뒤나 켜지 않았으면 부르지 않는다', async () => {
    const running = await open({});
    await screen.findByRole('button', { name: M.check });
    running.view.unmount();
    expect(running.stop).toHaveBeenCalledTimes(1);

    const checked = await open({});
    fireEvent.click(await screen.findByRole('button', { name: M.check }));
    await screen.findByText(M.captureOk);
    openApp();
    await vi.waitFor(() => expect(checked.order).toEqual(['stop', 'done']));
    checked.view.unmount();
    expect(checked.stop).toHaveBeenCalledTimes(1);

    const canceled = await open({ start: async () => ({ started: false }) });
    await screen.findByText(M.captureCanceled);
    openApp();
    await vi.waitFor(() => expect(canceled.order).toEqual(['done']));
  });
});

describe('시스템 뒤로 가기(D476)', () => {
  const back = () => {
    const e = new CustomEvent('uma:back', { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  };
  const show = (onBack?: () => void) => {
    const stop = vi.fn(async () => {});
    const bridge = {
      device: {
        permissions: async () => ({
          notifications: true,
          overlay: true,
          batteryUnrestricted: true,
          manufacturer: 'google',
          sdkInt: 34,
        }),
      },
      overlay: { state: async () => ({ shown: false }) },
      capture: { start: async () => ({ started: true }), stop },
    } as unknown as AndroidBridge;
    const onDone = vi.fn();
    const view = render(<SetupScreen bridge={bridge} onDone={onDone} onBack={onBack} />);
    return { stop, onDone, view };
  };

  it('설정에서 열었으면 시험 캡처를 끄고 닫는다', async () => {
    const onBack = vi.fn();
    const { stop, onDone, view } = show(onBack);
    fireEvent.click(await screen.findByRole('button', { name: M.test }));
    await screen.findByRole('button', { name: M.check });
    expect(back()).toBe(true);
    await vi.waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
    view.unmount();
    expect(back()).toBe(false);
  });

  it('처음 켰을 때는 시스템에 맡긴다(앱이 뒤로 간다)', async () => {
    show();
    await screen.findByRole('button', { name: M.test });
    expect(back()).toBe(false);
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
