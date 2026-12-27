import { describe, expect, it, vi } from 'vitest';
import type { AndroidAiBridge, AndroidBridge } from './android-bridge.ts';
import { createAndroidPlatform } from './android.ts';
import type { DesktopBridge } from './bridge.ts';
import { createElectronPlatform } from './electron.ts';
import { createWebPlatform } from './web.ts';

const bridgeWith = (ai?: DesktopBridge['ai']) =>
  ({ appVersion: '1', os: 'win32', packaged: false, ...(ai ? { ai } : {}) }) as DesktopBridge;

describe('Platform.ai(T23)', () => {
  it('웹판과 이전 preload에는 없다', () => {
    expect(createWebPlatform().ai).toBeUndefined();
    expect(createElectronPlatform(bridgeWith()).ai).toBeUndefined();
  });

  it('데스크톱은 main에 그대로 넘기고, 키를 읽는 함수가 없다', async () => {
    const bridge = {
      hasKey: vi.fn(async () => true),
      setKey: vi.fn(async () => ({ ok: true as const })),
      clearKey: vi.fn(async () => {}),
      models: vi.fn(async () => ({ ok: false as const, error: 'offline' as const })),
      ask: vi.fn(async () => ({ ok: false as const, error: 'timeout' as const })),
      cancel: vi.fn(async () => {}),
    };
    const ai = createElectronPlatform(bridgeWith(bridge)).ai!;
    expect(ai.providers).toEqual(['claude', 'gemini']);
    expect(Object.keys(ai).sort()).toEqual([
      'ask',
      'cancel',
      'clearKey',
      'hasKey',
      'models',
      'providers',
      'setKey',
    ]);
    expect(await ai.setKey('gemini', 'k')).toEqual({ ok: true });
    expect(bridge.setKey).toHaveBeenCalledWith('gemini', 'k');
    expect(await ai.models('claude')).toEqual({ ok: false, error: 'offline' });
  });

  const androidWith = (ai?: Partial<AndroidAiBridge>) => {
    const overlay = { onMessage: () => () => {}, onState: () => () => {}, state: async () => ({}) };
    const bridge = { appVersion: '1', os: 'Android', overlay, ...(ai ? { ai } : {}) };
    return createAndroidPlatform(bridge as unknown as AndroidBridge).ai;
  };
  const req = { provider: 'claude', model: 'm', system: 's', input: 'i', schema: {} } as const;
  const usage = { input: 3, cached: 1, output: 2 };

  it('안드로이드는 다리에 있을 때만 있고, 키를 읽는 함수가 없다', () => {
    expect(androidWith()).toBeUndefined();
    const ai = androidWith({})!;
    expect(ai.providers).toEqual(['claude', 'gemini']);
    expect(Object.keys(ai)).not.toContain('getKey');
  });

  it('안드로이드: 답의 글을 JSON으로 읽고, JSON이 아니면 버리되 쓴 토큰은 알린다', async () => {
    const answer = (text: string) =>
      androidWith({ ask: async () => ({ ok: true, text, usage }) })!.ask(req);
    expect(await answer('{"pick":2}')).toEqual({ ok: true, json: { pick: 2 }, usage });
    for (const bad of ['아니오', '{"pick":', '{"pick":1} 끝', "{pick:'a'}"])
      expect(await answer(bad)).toEqual({ ok: false, error: 'bad-output', usage });
    const failed = { ok: false, error: 'refused', usage } as const;
    expect(await androidWith({ ask: async () => failed })!.ask(req)).toEqual(failed);
  });
});
