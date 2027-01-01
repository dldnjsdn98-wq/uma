import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AndroidBridge, Platform } from '@uma/platform';

const sent = vi.hoisted(() => [] as unknown[]);
vi.mock('@uma/runtime', () => ({
  intents: { send: async (name: string, payload: unknown) => void sent.push([name, payload]) },
}));
const { leaveOnConnect, wireQuickStart } = await import('./quick-start.ts');

beforeEach(() => void (sent.length = 0));

describe('타일·바로 가기(T19b)', () => {
  it('부탁이 있을 때만 한 번 연결하고, 앱이 떠 있을 때 다시 부탁해도 연결한다', async () => {
    let waiting = true;
    let again = () => {};
    const device = {
      takeQuickStart: async () => {
        const w = waiting;
        waiting = false;
        return w;
      },
      onQuickStart: (cb: () => void) => {
        again = cb;
        return () => {};
      },
    };
    await wireQuickStart({ device } as unknown as AndroidBridge);
    expect(sent).toEqual([['training.connect', {}]]);
    again();
    await vi.waitFor(() => expect(waiting).toBe(false));
    expect(sent).toHaveLength(1);
    waiting = true;
    again();
    await vi.waitFor(() => expect(sent).toHaveLength(2));
  });

  it('이 기능이 없는 앱에서도 멈추지 않는다', async () => {
    await wireQuickStart({ device: {} } as unknown as AndroidBridge);
    expect(sent).toEqual([]);
  });
});

describe('연결하면 게임으로 가기(T19b)', () => {
  const setup = (
    over: {
      overlay?: boolean;
      shows?: boolean;
      on?: boolean;
      ok?: boolean;
      sharing?: boolean;
    } = {},
  ) => {
    const { overlay = true, shows = true, on = true, ok = true, sharing = true } = over;
    const calls: string[] = [];
    const bridge = {
      device: {
        permissions: async () => ({ notifications: true, overlay }),
        leaveApp: async () => void calls.push('leave'),
      },
      overlay: {
        show: async (o?: { whileCapturing?: boolean }) => {
          if (o?.whileCapturing && !sharing) return false;
          calls.push('bubble');
          return shows;
        },
      },
    } as unknown as AndroidBridge;
    const frames = vi.fn(async function* () {});
    const start = vi.fn(async () => (ok ? { kind: 'android', frames, stop() {} } : null));
    const platform = leaveOnConnect(
      bridge,
      { capture: { picker: 'browser', start } } as unknown as Platform,
      () => on,
    );
    return { platform, calls, frames };
  };
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it('인식기가 프레임을 받기 시작하면 버블을 띄우고 게임으로 간다(한 번만)', async () => {
    const { platform, calls, frames } = setup();
    const src = (await platform.capture!.start())!;
    await settle();
    expect(calls).toEqual([]); // 준비하다 실패하면 앱에 머문다
    src.frames();
    src.frames();
    await settle();
    expect(calls).toEqual(['bubble', 'leave']);
    expect(frames).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['설정을 껐을 때', { on: false }, []],
    ['권한 안내가 남았을 때', { overlay: false }, []],
    ['버블을 띄우지 못했을 때', { shows: false }, ['bubble']],
    ['그사이 공유가 끝났을 때(D493)', { sharing: false }, []],
  ])('%s는 앱에 머문다', async (_, over, expected) => {
    const { platform, calls } = setup(over);
    (await platform.capture!.start())!.frames();
    await settle();
    expect(calls).toEqual(expected);
  });

  it('허락하지 않으면 아무 일도 하지 않는다', async () => {
    const { platform, calls } = setup({ ok: false });
    expect(await platform.capture!.start()).toBeNull();
    expect(calls).toEqual([]);
  });
});
