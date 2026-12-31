import { describe, expect, it } from 'vitest';
import { createMemoryBackend, createStorage, defineStore } from '@uma/storage';
import { z } from 'zod';
import { settingsStore } from './settings.ts';

describe('shell.settings', () => {
  it('v1 → v7: 밀도·사이드바 기본값, theme → colorMode, uiTheme 기본값, 버블은 배지만·접지 않음, 스킬 화면 테두리와 연결하면 게임으로 가기 켬', async () => {
    const v1 = defineStore({
      name: 'shell.settings',
      version: 1,
      schema: z.any(),
      defaults: () => ({}),
    });
    const backend = createMemoryBackend();
    const old = createStorage(backend);
    await old.register([v1]);
    await old
      .single(v1)
      .set({ includeUnreleased: true, theme: 'dark', showPreview: false, lastRoute: '/goal' });
    const next = createStorage(backend);
    await next.register([settingsStore]);
    expect(await next.single(settingsStore).get()).toEqual({
      includeUnreleased: true,
      colorMode: 'dark',
      uiTheme: 'racecourse',
      density: 'comfortable',
      sidebarCollapsed: false,
      showPreview: false,
      lastRoute: '/goal',
      bubbleAlert: 'badge',
      bubbleCollapseSec: 0,
      skillOutlines: true,
      leaveOnConnect: true,
    });
  });

  it('v4 → v7: 기본값(자동 펼침·접지 않음)은 배지만으로, 고른 값은 그대로', async () => {
    const v4 = defineStore({
      name: 'shell.settings',
      version: 4,
      schema: z.any(),
      defaults: () => ({}),
      migrations: { 2: (p) => p, 3: (p) => p, 4: (p) => p },
    });
    const base = {
      includeUnreleased: false,
      colorMode: 'system',
      uiTheme: 'racecourse',
      density: 'comfortable',
      sidebarCollapsed: false,
      showPreview: false,
      lastRoute: null,
    };
    for (const [before, after] of [
      [
        { bubbleAlert: 'expand', bubbleCollapseSec: 0 },
        { bubbleAlert: 'badge', bubbleCollapseSec: 0 },
      ],
      [
        { bubbleAlert: 'expand', bubbleCollapseSec: 10 },
        { bubbleAlert: 'expand', bubbleCollapseSec: 10 },
      ],
      [
        { bubbleAlert: 'vibrate', bubbleCollapseSec: 0 },
        { bubbleAlert: 'vibrate', bubbleCollapseSec: 0 },
      ],
    ] as const) {
      const backend = createMemoryBackend();
      const old = createStorage(backend);
      await old.register([v4]);
      await old.single(v4).set({ ...base, ...before });
      const next = createStorage(backend);
      await next.register([settingsStore]);
      expect(await next.single(settingsStore).get()).toEqual({
        ...base,
        ...after,
        skillOutlines: true,
        leaveOnConnect: true,
      });
    }
  });

  it('v5 → v6: 고른 값은 그대로 두고 스킬 화면 테두리만 켜서 채운다', async () => {
    const v5 = defineStore({
      name: 'shell.settings',
      version: 5,
      schema: z.any(),
      defaults: () => ({}),
      migrations: { 2: (p) => p, 3: (p) => p, 4: (p) => p, 5: (p) => p },
    });
    const { skillOutlines: _new, leaveOnConnect: _later, ...defaults } = settingsStore.defaults();
    const saved = { ...defaults, showPreview: true, lastRoute: '/deck', bubbleAlert: 'expand' };
    const backend = createMemoryBackend();
    const old = createStorage(backend);
    await old.register([v5]);
    await old.single(v5).set(saved);
    const next = createStorage(backend);
    await next.register([settingsStore]);
    expect(await next.single(settingsStore).get()).toEqual({
      ...saved,
      skillOutlines: true,
      leaveOnConnect: true,
    });
  });
});
