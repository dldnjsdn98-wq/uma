import { describe, expect, it } from 'vitest';
import { createMemoryBackend, createStorage, defineStore } from '@uma/storage';
import { z } from 'zod';
import { settingsStore } from './settings.ts';

describe('shell.settings', () => {
  it('v1 → v4: 밀도·사이드바 기본값, theme → colorMode, uiTheme 기본값, 버블은 지금 동작(자동 펼침·접지 않음)', async () => {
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
      bubbleAlert: 'expand',
      bubbleCollapseSec: 0,
    });
  });
});
