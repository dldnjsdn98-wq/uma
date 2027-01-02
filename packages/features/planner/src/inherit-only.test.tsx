// @vitest-environment jsdom
/** 계승 전용 개체(B12): 거르기는 켰을 때만 하고, 끄면 자동 설계에 보내는 값이 그대로다 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Signal } from '@preact/signals';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/preact';
import { buildAffinityIndex } from '@uma/domain/affinity';
import { fillDraft } from '@uma/domain/lineage';
import { initRuntime, startFeatures } from '@uma/runtime';
import type { FactorIndividual } from '@uma/schema/factors';
import { createMemoryBackend, createStorage, defineStore } from '@uma/storage';
import type { PlannerData } from './data.ts';
import type { PlannerState } from './store.ts';

vi.mock('@uma/feature-factors/selectors', async () => {
  const { signal } = await import('@preact/signals');
  return { factorIndividuals: { list: signal([]) } };
});
vi.mock('./data.ts', async (orig) => ({
  ...(await orig<object>()),
  loadFactorCatalog: () => new Promise(() => undefined),
}));

const { default: planner } = await import('./index.ts');
const { plannerFilters, plannerState, setInheritOnlyFilter, setSettings, undo } =
  await import('./actions.ts');
const { usePlannerCtx, usePlannerRequest } = await import('./use-planner.ts');
const { requestSignature } = await import('./model.ts');
const { Conditions } = await import('./Conditions.tsx');
const { NodeDrawer } = await import('./NodeDrawer.tsx');
const { TreeWorkspace } = await import('./Tree.tsx');
const { plannerStateSchema } = await import('./store.ts');
const { factorIndividuals } = await import('@uma/feature-factors/selectors');
const individuals = factorIndividuals.list as Signal<readonly FactorIndividual[]>;

const aptitudes = {
  ...{ turf: 7, dirt: 7, short: 7, mile: 7, middle: 7, long: 7 },
  ...{ runner: 7, leader: 7, betweener: 7, chaser: 7 },
};
const cards = Array.from({ length: 4 }, (_, i) => ({
  id: String(100101 + i * 100),
  characterId: String(1001 + i),
  nameJa: '',
  aptitudes,
  dates: { krDate: '2024-01-01' },
  display: { label: `말${i}`, name: `말${i}` },
}));
const data = {
  catalog: { cards, card: (id: string) => cards.find((c) => c.id === id) },
  affinity: buildAffinityIndex({ items: [] }),
  affinityFile: { items: [], meta: { sources: [] } },
  inherited: [],
  skillName: (id: string) => id,
  factorEligible: () => false,
  version: 'v',
} as unknown as PlannerData;

const ind = (id: string, name: string, cardId: string | null, extra: object = {}) =>
  ({
    ...{ id, name, cardId },
    factors: [{ id: 'r', name: '마일', stars: 3, reviewed: true, category: 'aptitude' }],
    updatedAt: '2026-12-01T00:00:00Z',
    ...extra,
  }) as unknown as FactorIndividual;
const plain = [
  ind('a', '가', '100201'),
  ind('b', '나', '100201'),
  ind('c', '다', '100301'),
  ind('none', '카드 모름', null),
];
/** 나와 카드 모르는 개체에 표시 */
const marked = plain.map((x) =>
  x.id === 'b' || x.id === 'none' ? { ...x, inheritOnly: true } : x,
);

const platform = { kind: 'web', has: () => false } as unknown as Parameters<
  typeof initRuntime
>[0]['platform'];
const backend = createMemoryBackend();
let stop = () => {};
beforeAll(async () => {
  initRuntime({ storage: createStorage(backend), platform });
  ({ stop } = await startFeatures([planner]));
  await plannerState.reload();
});
afterAll(() => stop());
const DEFAULTS = plannerState.value.value;
beforeEach(async () => {
  await plannerFilters.set({ inheritOnly: false });
  await plannerState.set({
    ...DEFAULTS,
    draft: fillDraft([], 'middle').map((n) => (n.index === 0 ? { ...n, cardId: '100101' } : n)),
  });
});
afterEach(cleanup);

const hook = () =>
  renderHook(() => {
    const ctx = usePlannerCtx(data, null)!;
    return { ctx, request: usePlannerRequest(ctx)! };
  }).result;
const filterBy = (on: boolean) => act(() => setInheritOnlyFilter(on));
const idsOf = (r: ReturnType<typeof hook>) => r.current.request.individuals.map((x) => x.id);

describe('자동 설계 후보', () => {
  it('거르지 않으면 표시가 있어도 없을 때와 똑같은 값을 보낸다', () => {
    individuals.value = plain;
    const r = hook();
    const before = requestSignature(r.current.request);
    expect(idsOf(r)).toEqual(['a', 'b', 'c']);
    act(() => void (individuals.value = marked));
    expect(requestSignature(r.current.request)).toBe(before);
    expect(before).not.toContain('inheritOnly');
  });

  it('켜면 표시한 개체만 후보고, 끄면 처음과 같다', async () => {
    individuals.value = marked;
    const r = hook();
    const before = requestSignature(r.current.request);
    await filterBy(true);
    expect(idsOf(r)).toEqual(['b']);
    await filterBy(false);
    expect(requestSignature(r.current.request)).toBe(before);
    // 개체를 아예 쓰지 않기로 했으면 켜도 보내지 않는다
    await filterBy(true);
    await act(async () => void (await setSettings({ useIndividuals: false })));
    expect(idsOf(r)).toEqual([]);
    // 거르기는 편집이 아니라 되돌리기에 들어가지 않는다
    await act(async () => {
      undo();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(idsOf(r)).toEqual(['b']);
  });

  it('사용자가 고정한 개체는 표시가 없어도 남고, 자동 칸의 개체는 거른다', async () => {
    individuals.value = marked;
    await plannerState.set({
      ...plannerState.value.value,
      draft: plannerState.value.value.draft.map((n) =>
        n.index === 1
          ? { ...n, cardId: '100301', individualId: 'c', mode: 'exact' }
          : n.index === 2
            ? { ...n, cardId: '100201', individualId: 'a' }
            : n,
      ),
    });
    const r = hook();
    await filterBy(true);
    expect(idsOf(r)).toEqual(['b', 'c']);
    // 칸에 이미 둔 개체의 이름과 인자는 그대로 읽는다
    expect(r.current.ctx.individual('a')?.name).toBe('가');
  });

  it('백업에 거르기를 함께 담고, 거르기가 없던 백업은 꺼서 복원한다', async () => {
    await filterBy(true);
    const payload = await planner.backup!.export();
    await filterBy(false);
    await act(() => planner.backup!.import(payload));
    await vi.waitFor(() => expect(plannerFilters.value.value.inheritOnly).toBe(true));
    const { 'planner.state': state } = payload.data as Record<string, unknown>;
    await act(() => planner.backup!.import({ version: 1, data: { 'planner.state': state } }));
    await vi.waitFor(() => expect(plannerFilters.value.value.inheritOnly).toBe(false));
  });
});

describe('화면', () => {
  const noop = () => undefined;
  const options = () =>
    [...(screen.getByLabelText('실제 개체') as HTMLSelectElement).options].map((o) => o.text);
  function Drawer() {
    const ctx = usePlannerCtx(data, null)!;
    return <NodeDrawer ctx={ctx} index={1} onClose={noop} onRecommend={noop} />;
  }
  const filter = () => screen.getByLabelText('계승 전용 개체만');
  const click = (el: Element) =>
    act(async () => {
      fireEvent.click(el);
      await new Promise((r) => setTimeout(r, 0));
    });

  it('칸의 실제 개체 목록: 표시를 글자로 보이고, 켜면 표시한 개체와 지금 둔 개체만 남긴다', async () => {
    individuals.value = marked;
    render(<Drawer />);
    expect(options()).toEqual(['쓰지 않음', '가', '나 (계승 전용)', '다']);
    await click(filter());
    expect(plannerFilters.value.value.inheritOnly).toBe(true);
    expect(options()).toEqual(['쓰지 않음', '나 (계승 전용)']);
    await click(filter());
    await act(async () => {
      fireEvent.change(screen.getByLabelText('실제 개체'), { target: { value: 'a' } });
      await new Promise((r) => setTimeout(r, 0));
    });
    await click(filter());
    expect(options()).toEqual(['쓰지 않음', '가', '나 (계승 전용)']);
    expect(screen.getByLabelText('실제 개체')).toHaveProperty('value', 'a');
  });

  it('켜면 다른 칸에 고정한 개체는 이 칸의 목록에 끼지 않는다', async () => {
    individuals.value = marked;
    await plannerState.set({
      ...plannerState.value.value,
      draft: plannerState.value.value.draft.map((n) =>
        n.index === 2 ? { ...n, cardId: '100301', individualId: 'c', mode: 'exact' } : n,
      ),
    });
    const r = hook();
    render(<Drawer />);
    await click(filter());
    expect(options()).toEqual(['쓰지 않음', '나 (계승 전용)']);
    // 자동 설계는 고정을 지켜야 해서 그대로 보낸다
    expect(idsOf(r)).toEqual(['b', 'c']);
  });

  it('이 기능을 모르는 예전 탭이 가계도를 다시 저장해도 거르기가 남는다', async () => {
    individuals.value = marked;
    const r = hook();
    render(<Drawer />);
    await click(filter());
    expect(idsOf(r)).toEqual(['b']);
    // 예전 탭: 거르기를 모르는 v1 형식으로 읽고 쓴다(`planner.state`의 형식은 이 기능 앞뒤로 같다)
    const old = defineStore<PlannerState>({
      name: 'planner.state',
      version: 1,
      schema: plannerStateSchema,
      defaults: () => DEFAULTS,
    });
    const tab = createStorage(backend);
    await tab.register([old]);
    await tab.single(old).update((s) => ({ ...s, settings: { ...s.settings, budgetMs: 60000 } }));
    await act(() => plannerState.reload());
    expect(plannerState.value.value.settings.budgetMs).toBe(60000);
    expect(idsOf(r)).toEqual(['b']);
    expect(filter()).toHaveProperty('checked', true);
  });

  it('설계 조건의 고급에서도 켜고, 개체를 쓰지 않으면 누를 수 없다', async () => {
    individuals.value = marked;
    function Panel() {
      const ctx = usePlannerCtx(data, null)!;
      return <Conditions ctx={ctx} hasGoal={false} goalRace={null} onRentals={noop} />;
    }
    render(<Panel />);
    await click(screen.getByRole('button', { name: /^고급/ }));
    const toggle = () => screen.getByRole('switch', { name: '계승 전용 개체만' });
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    await click(toggle());
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    await click(screen.getByRole('switch', { name: '인자 평가 개체 사용' }));
    expect(toggle()).toHaveProperty('disabled', true);
  });

  it('트리 칸은 표시한 개체에만 배지를 단다', async () => {
    individuals.value = marked;
    await plannerState.set({
      ...plannerState.value.value,
      draft: plannerState.value.value.draft.map((n) =>
        n.index === 1
          ? { ...n, cardId: '100201', individualId: 'b' }
          : n.index === 2
            ? { ...n, cardId: '100301', individualId: 'c' }
            : n,
      ),
    });
    function Page() {
      const ctx = usePlannerCtx(data, null)!;
      return <TreeWorkspace ctx={ctx} onOpen={noop} onImage={noop} onSlots={noop} />;
    }
    const { container } = render(<Page />);
    const node = (i: number) => container.querySelector(`[data-node="${i}"]`)!.textContent;
    expect(node(1)).toContain('계승 전용');
    expect(node(2)).not.toContain('계승 전용');
  });
});
