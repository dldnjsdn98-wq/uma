// @vitest-environment jsdom
/** 이 기능을 모르는 예전 탭(v1 형식)이 같은 개체와 설정을 다시 저장해도 계승 전용 표시와 거르기가 남는지(B12) */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { z } from 'zod';
import { buildFactorCatalog } from '@uma/domain/factors';
import { initRuntime, persisted, startFeatures } from '@uma/runtime';
import { FactorCriteria, FactorIndividual } from '@uma/schema/factors';
import { createMemoryBackend, createStorage, defineStore } from '@uma/storage';

vi.mock('@uma/feature-goal/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return {
    activeGoalProfile: signal(null),
    goalProfileStatus: signal('none'),
    activeGoalAdjustments: signal(null),
    goalList: signal([]),
  };
});
vi.mock('./data.ts', () => ({
  loadCatalog: async () =>
    buildFactorCatalog({ skills: [], details: [], catalog: { items: [], raceNames: [] } }),
  loadGuides: async () => [],
  data: () => {
    const none = () => new Promise(() => undefined);
    return { catalog: none, load: none };
  },
}));

const { default: factors } = await import('./index.ts');
const { default: FactorsPage } = await import('./FactorsPage.tsx');
const { newIndividual, removeIndividual, saveDraft, saveIndividual, setInheritOnly } =
  await import('./actions.ts');
const { deps, ensureCatalog } = await import('./state.ts');
const { factorIndividuals } = await import('./selectors.ts');
const { prefsStore } = await import('./store.ts');

// 예전 탭의 store: main에 있던 v1 형식 그대로(모르는 칸은 읽고 쓸 때 빠진다)
const OldIndividual = FactorIndividual.omit({ inheritOnly: true });
const oldIndividuals = defineStore<FactorIndividual>({
  kind: 'keyed',
  name: 'factors.individuals',
  version: 1,
  schema: OldIndividual,
});
const oldPrefs = defineStore({
  name: 'factors.prefs',
  version: 1,
  schema: z.object({
    criteria: FactorCriteria,
    sort: z.enum(['score', 'status', 'updated', 'name']),
    passOnly: z.boolean(),
    compare: z.array(z.string()).max(20),
    showUnneeded: z.boolean().optional(),
  }),
  defaults: () => prefsStore.defaults(),
});
const oldDraft = defineStore<{ individual: FactorIndividual | null }>({
  name: 'factors.draft',
  version: 1,
  schema: z.object({ individual: OldIndividual.nullable() }),
  defaults: () => ({ individual: null }),
});

const backend = createMemoryBackend();
const old = createStorage(backend);
let stop = () => {};
beforeAll(async () => {
  initRuntime({
    storage: createStorage(backend),
    platform: { kind: 'web', info: { appVersion: '0' }, files: {}, has: () => false },
  } as never);
  ({ stop } = await startFeatures([factors]));
  await old.register([oldIndividuals, oldPrefs, oldDraft]);
  await ensureCatalog();
});
afterAll(() => {
  cleanup();
  stop();
});

/** 다른 탭의 저장은 알림이 오지 않는다: 이 탭이 다시 읽게 한다 */
const reread = () =>
  act(async () => {
    await persisted(prefsStore).reload();
    await deps().individuals.delete('none');
    await new Promise((r) => setTimeout(r, 20));
  });
const marked = () => factorIndividuals.list.value.filter((x) => x.inheritOnly).map((x) => x.name);
const filter = () => screen.getByRole('checkbox', { name: '계승 전용만' }) as HTMLInputElement;
const seed = (name: string) => saveIndividual(deps(), newIndividual(deps(), { name }));
/** 예전 탭이 모든 개체와 설정을 고쳐 다시 저장한다 */
async function resaveInOldTab() {
  const handle = old.keyed(oldIndividuals);
  for (const { id, value } of await handle.list())
    await handle.put(id, { ...value, memo: '예전 탭' });
  await old.single(oldPrefs).update((p) => ({ ...p, sort: 'name' }));
  await reread();
}

beforeEach(async () => {
  cleanup();
  for (const { id } of await deps().individuals.list()) await removeIndividual(deps(), id);
  await reread();
  render(<FactorsPage subpath="" query={new URLSearchParams()} {...({} as object)} />);
  const [a] = [await seed('가'), await seed('나')];
  await setInheritOnly(deps(), a.id, true);
  await waitFor(() => expect(marked()).toEqual(['가']));
  if (!filter().checked) await act(async () => void fireEvent.click(filter()));
});

it('개체와 설정을 다시 저장해도 표시와 거르기가 남는다', async () => {
  await resaveInOldTab();
  expect(factorIndividuals.list.value.map((x) => x.memo)).toEqual(['예전 탭', '예전 탭']);
  expect(persisted(prefsStore).value.value.sort).toBe('name');
  expect(marked()).toEqual(['가']);
  expect(filter().checked).toBe(true);
  expect(screen.getByText('개체 2개 중 1개')).toBeTruthy();
});

it('그 뒤에 내보내고 복원해도 그대로고, 이 기능이 없던 백업은 표시 없이 복원한다', async () => {
  const before = await factors.backup!.export();
  await resaveInOldTab();
  const payload = await factors.backup!.export();
  await factors.backup!.import(payload);
  await reread();
  expect(marked()).toEqual(['가']);
  expect(filter().checked).toBe(true);

  // 예전 앱이 만든 백업에는 아는 칸만 있다
  const d = before.data as { individuals: unknown[]; prefs: unknown; media: object };
  const data = {
    individuals: d.individuals.map((x) => OldIndividual.parse(x)),
    prefs: oldPrefs.schema.parse(d.prefs),
    media: d.media,
  };
  await factors.backup!.validate!({ version: 1, data });
  await factors.backup!.import({ version: 1, data });
  await reread();
  expect(factorIndividuals.list.value).toHaveLength(2);
  expect(marked()).toEqual([]);
  expect(filter().checked).toBe(false);
});

it('지운 개체의 표시는 남지 않는다: 예전 탭이 같은 개체를 다시 저장해도 표시가 없다', async () => {
  const a = factorIndividuals.list.value.find((x) => x.name === '가')!;
  await removeIndividual(deps(), a.id);
  await old.keyed(oldIndividuals).put(a.id, a);
  await reread();
  expect(factorIndividuals.byId(a.id)?.name).toBe('가');
  expect(marked()).toEqual([]);
});

it('예전 탭이 임시 입력을 다시 저장해도, 이어서 열어 저장할 때 표시가 꺼지지 않는다', async () => {
  const a = factorIndividuals.list.value.find((x) => x.name === '가')!;
  await saveDraft(deps(), a);
  await old.single(oldDraft).update((d) => ({
    individual: { ...d.individual!, memo: '예전 탭' },
  }));
  cleanup();
  render(<FactorsPage subpath="draft" query={new URLSearchParams()} {...({} as object)} />);
  const box = await screen.findByRole('switch', { name: '계승 전용' });
  expect(box.getAttribute('aria-checked')).toBe('true');
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: '저장' })));
  await reread();
  expect(factorIndividuals.byId(a.id)).toMatchObject({ memo: '예전 탭', inheritOnly: true });
});
