// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { Platform } from '@uma/platform';
import { initRuntime, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { appSettings } from './selectors.ts';
import { settingsStore } from './settings.ts';
import shell, { whenSettingsLoaded } from './index.ts';

describe('첫 화면 전 설정 불러오기', () => {
  it('저장된 색 모드·사이드바를 읽은 뒤에 풀린다(기본값으로 그렸다 바뀌는 깜빡임 방지)', async () => {
    const backend = createMemoryBackend();
    const seed = createStorage(backend);
    await seed.register([settingsStore]);
    await seed
      .single(settingsStore)
      .update((s) => ({ ...s, colorMode: 'dark', sidebarCollapsed: true }));

    initRuntime({
      storage: createStorage(backend),
      platform: { kind: 'web', has: () => false } as unknown as Platform,
    });
    const { stop } = await startFeatures([shell]);
    await whenSettingsLoaded();
    expect(appSettings.value.colorMode).toBe('dark');
    expect(appSettings.value.sidebarCollapsed).toBe(true);
    stop();
  });
});
