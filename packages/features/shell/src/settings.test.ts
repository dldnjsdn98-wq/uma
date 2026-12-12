import { describe, expect, it } from 'vitest';
import { createMemoryBackend, createStorage, defineStore } from '@uma/storage';
import { z } from 'zod';
import { settingsStore, upsertKrJpPair } from './settings.ts';

describe('shell.settings', () => {
  it('v1 → v5: 밀도·사이드바 기본값, theme → colorMode, uiTheme 기본값, 버블은 지금 동작(자동 펼침·접지 않음), 격차 보정 없음', async () => {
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
      krJpAnchors: [],
    });
  });

  it('격차 보정 쌍: 같은 일본 날짜는 바꾸고 일본 날짜순으로 둔다', () => {
    const a = { jpDate: '2026-03-01', krDate: '2027-06-20' };
    const b = { jpDate: '2025-12-11', krDate: '2027-04-01' };
    expect(upsertKrJpPair([a], b)).toEqual([b, a]);
    expect(upsertKrJpPair([b, a], { jpDate: '2026-03-01', krDate: '2027-06-10' })).toEqual([
      b,
      { jpDate: '2026-03-01', krDate: '2027-06-10' },
    ]);
  });
});
