// @vitest-environment jsdom
/** 저장된 계획을 처음에 읽지 못했을 때(B19 5차 검수). 시험마다 앱을 새로 켠다 */
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type * as DataNs from '@uma/data';
import type { Platform } from '@uma/platform';
import type { FeaturePageProps, TrainingBudgetSnapshot } from '@uma/schema';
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

/** 저장된 것을 처음 n번 읽지 못하는 앱을 켠다 */
const boot = async (failures: number) => {
  const backend = createMemoryBackend();
  await backend.replaceAll(
    budgetStore.name,
    [['', { ...budgetStore.defaults(), points: 640 }]],
    budgetStore.version,
  );
  const read = backend.readMany.bind(backend);
  const readMany = vi.spyOn(backend, 'readMany');
  for (let i = 0; i < failures; i++) readMany.mockRejectedValueOnce(new Error('읽지 못함'));
  const { initRuntime, intents } = await import('@uma/runtime');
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
  /** 이제부터의 읽기를 붙잡고, 부를 때마다 먼저 시작한 것부터 하나씩 끝낸다 */
  const hold = () => {
    const waiting: (() => void)[] = [];
    readMany.mockImplementation(async (stores) => {
      await new Promise<void>((done) => waiting.push(done));
      return read(stores);
    });
    return { waiting, finish: async () => (waiting.shift()?.(), await quiet()) };
  };
  const show = () => render(<Page {...({} as FeaturePageProps)} />);
  return { show, hold, intents };
};
/** 이어지는 읽기가 시작될 때까지 */
const quiet = () => new Promise((r) => setTimeout(r, 5));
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
  (await boot(1)).show();
  expect((await points()).value).toBe('640');
});

it('화면을 열어도 읽지 못하면 알리고, [다시 시도]로 저장된 계획을 보인다', async () => {
  (await boot(2)).show();
  const retry = await screen.findByRole('button', { name: m.retry });
  expect(screen.getByText(m.stateFailed)).toBeTruthy();
  // 기본값을 저장된 것처럼 보이지 않는다
  expect(screen.queryByRole('textbox')).toBeNull();
  fireEvent.click(retry);
  expect((await points()).value).toBe('640');
  expect(screen.queryByText(m.stateFailed)).toBeNull();
});

it('읽는 중에 닫았다 다시 열어도 서로의 읽기를 버리지 않고 끝난다(6차 검수)', async () => {
  const { show, hold } = await boot(1);
  const { waiting, finish } = hold();
  const first = show();
  await vi.waitFor(() => expect(waiting).toHaveLength(1));
  first.unmount();
  show();
  await quiet();
  for (let i = 0; i < 8; i++) await finish();
  expect(screen.getByRole<HTMLInputElement>('textbox', { name: m.settings.points }).value).toBe(
    '640',
  );
  // 끝없이 다시 읽고 있지 않다
  expect(waiting).toEqual([]);
});

it('다시 연 화면이 함께 기다리던 읽기가 실패하면 알리고, [다시 시도]로 읽는다(6차 검수)', async () => {
  const { show } = await boot(2);
  show().unmount();
  show();
  fireEvent.click(await screen.findByRole('button', { name: m.retry }));
  expect((await points()).value).toBe('640');
});

it('읽는 사이 육성과 맞추기가 거듭 시작돼도 읽기가 끝난다(6차 검수)', async () => {
  const { show, hold, intents } = await boot(1);
  const snap: TrainingBudgetSnapshot = {
    version: 1,
    activeId: null,
    generation: 1,
    revision: 1,
    turn: null,
    observedAt: null,
    ptState: 'unlinked',
    points: null,
    candidatesState: 'unread',
    hints: [],
    owned: [],
    discount: null,
  };
  const off = intents.register('training', { 'training.getBudgetSnapshot': async () => snap });
  const { waiting, finish } = hold();
  show();
  await vi.waitFor(() => expect(waiting.length).toBeGreaterThan(0));
  for (let i = 0; i < 8; i++) {
    fireEvent(window, new Event('focus'));
    await quiet();
    await finish();
  }
  expect(screen.getByRole('textbox', { name: m.settings.points })).toBeTruthy();
  off();
});
