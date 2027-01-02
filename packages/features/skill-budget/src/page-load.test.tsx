// @vitest-environment jsdom
/** 저장된 계획을 처음에 읽지 못했을 때(B19 5차 검수). 시험마다 앱을 새로 켠다 */
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type * as DataNs from '@uma/data';
import type { Platform } from '@uma/platform';
import type { FeaturePageProps } from '@uma/schema';
import { createMemoryBackend } from '@uma/storage';
import { m } from './messages.ts';
import { budgetStore } from './store.ts';

vi.mock('@uma/data', async (orig) => ({
  ...(await orig<typeof DataNs>()),
  createDataClient: () => ({
    load: async () => ({ items: [] }),
    guides: async () => [],
  }),
}));
vi.mock('@uma/feature-goal/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { activeGoalProfile: signal(null), goalProfileStatus: signal('none') };
});

/** 저장된 것을 처음 n번 읽지 못하는 앱을 켜고 구입장을 연다 */
const open = async (failures: number) => {
  const backend = createMemoryBackend();
  await backend.replaceAll(
    budgetStore.name,
    [['', { ...budgetStore.defaults(), points: 640 }]],
    budgetStore.version,
  );
  const readMany = vi.spyOn(backend, 'readMany');
  for (let i = 0; i < failures; i++) readMany.mockRejectedValueOnce(new Error('읽지 못함'));
  const { initRuntime } = await import('@uma/runtime');
  const { createStorage } = await import('@uma/storage');
  const storage = createStorage(backend);
  const feature = (await import('./index.ts')).default;
  const { default: Page } = await import('./SkillBudgetPage.tsx');
  initRuntime({
    storage,
    platform: { kind: 'web', capabilities: new Set(), has: () => false } as unknown as Platform,
  });
  await storage.register(feature.storage!);
  await vi.waitFor(() => expect(readMany).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 0));
  render(<Page {...({} as FeaturePageProps)} />);
};
const points = () => screen.findByRole<HTMLInputElement>('textbox', { name: m.settings.points });

beforeEach(() => {
  vi.resetModules();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('앱을 켤 때 한 번 읽지 못했으면 화면을 열 때 다시 읽는다', async () => {
  await open(1);
  expect((await points()).value).toBe('640');
});

it('화면을 열어도 읽지 못하면 알리고, [다시 시도]로 저장된 계획을 보인다', async () => {
  await open(2);
  const retry = await screen.findByRole('button', { name: m.retry });
  expect(screen.getByText(m.stateFailed)).toBeTruthy();
  // 기본값을 저장된 것처럼 보이지 않는다
  expect(screen.queryByRole('textbox')).toBeNull();
  fireEvent.click(retry);
  expect((await points()).value).toBe('640');
  expect(screen.queryByText(m.stateFailed)).toBeNull();
});
