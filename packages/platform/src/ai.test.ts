import { describe, expect, it, vi } from 'vitest';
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
});
