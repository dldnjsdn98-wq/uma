import { signal } from '@preact/signals';
import { expect, it, vi } from 'vitest';
import { initRuntime } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';

const shell = vi.hoisted(() => ({ set: (_: boolean) => {} }));
vi.mock('@uma/feature-shell/selectors', () => {
  const appSettings = signal({ showPreview: false });
  shell.set = (showPreview) => (appSettings.value = { showPreview });
  return { appSettings, includeUnreleased: signal(false) };
});

it('인식 진단은 안드로이드와 데스크톱에서 설정을 따르고, 웹에서는 늘 꺼져 있다', async () => {
  const platform = { kind: 'web' };
  initRuntime({ storage: createStorage(createMemoryBackend()), platform: platform as never });
  const { diagEnabled } = await import('./live-state.ts');
  const seen = ['web', 'desktop', 'android'].map((kind) => {
    platform.kind = kind;
    return [false, true].map((on) => {
      shell.set(on);
      return diagEnabled.value;
    });
  });
  expect(seen).toEqual([
    [false, false],
    [false, true],
    [false, true],
  ]);
});
