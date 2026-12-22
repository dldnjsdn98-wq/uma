// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { buildAffinityIndex } from '@uma/domain/affinity';
import { evaluateTree, fillDraft, type IndividualSource } from '@uma/domain/lineage';
import { initRuntime, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { plannerState } from './actions.ts';
import type { PlannerCtx } from './context.ts';
import planner from './index.ts';
import { TreeWorkspace } from './Tree.tsx';

const platform = { kind: 'web', has: () => false } as unknown as Parameters<
  typeof initRuntime
>[0]['platform'];
let stop = () => {};
beforeAll(async () => {
  initRuntime({ storage: createStorage(createMemoryBackend()), platform });
  ({ stop } = await startFeatures([planner]));
  await plannerState.reload();
});
afterAll(() => stop());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** 화면 폭 흉내: resize로 폰 폭 여부를 바꾼다 */
function stubWidth(phone: boolean) {
  let matches = phone;
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return matches;
    },
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  }));
  return {
    resize: (next: boolean) =>
      act(() => {
        matches = next;
        listeners.forEach((fn) => fn());
      }),
  };
}

const APT = { turf: 7, dirt: 7, short: 7, mile: 7, middle: 7, long: 7 };
const cards = Array.from({ length: 31 }, (_, i) => ({
  id: String(100101 + i * 100),
  characterId: String(1001 + i),
  nameJa: '',
  aptitudes: { ...APT, runner: 7, leader: 7, betweener: 7, chaser: 7 },
  display: { label: `말${i}`, name: `말${i}` },
}));
const individual: IndividualSource = {
  id: 'ind',
  name: '내 개체',
  cardId: cards[1]!.id,
  factors: [],
  own: null,
  skills: {},
};

function Page({ individualAt }: { individualAt?: number }) {
  const card = (id: string) => cards.find((c) => c.id === id);
  const draft = fillDraft([], 'middle').map((n) => ({
    ...n,
    cardId: cards[n.index]!.id,
    ...(n.index === individualAt ? { individualId: individual.id } : {}),
  }));
  const evaluation = evaluateTree(draft, {
    card: card as never,
    isOwned: () => true,
    race: { surface: 'turf', distance: 2400, pace: '2' },
    individuals: () => individual,
  });
  const ctx = {
    data: { affinityFile: { meta: { sources: [] } } },
    state: plannerState.value.value,
    inputs: { output: 'middle' },
    card,
    isOwned: () => true,
    individual: () => individual,
    affinity: buildAffinityIndex({ items: [] }),
    evaluation,
    draft,
    editDraft: draft,
    previewing: false,
  } as unknown as PlannerCtx;
  const noop = () => undefined;
  return <TreeWorkspace ctx={ctx} onOpen={noop} onImage={noop} onSlots={noop} />;
}

const slotsIn = (el: HTMLElement) =>
  [...el.querySelectorAll('[data-node]')].map((x) => Number(x.getAttribute('data-node')));
const list = (name: string) => screen.getByRole('list', { name });
const zoom = () => screen.queryByRole('group', { name: '트리 배율' });

describe('폰 세로 목록(B5)', () => {
  it('폰에서는 부모별 목록이 기본이고, 부모 아래에 그 조부모가 온다', () => {
    stubWidth(true);
    render(<Page />);
    expect(slotsIn(list('최종 주자'))).toEqual([0]);
    expect(slotsIn(list('부모 1 계통'))).toEqual([1, 3, 4]);
    expect(slotsIn(list('부모 2 계통'))).toEqual([2, 5, 6]);
    expect(zoom()).toBeNull();
  });

  it('윗세대 보기를 켜면 조부모마다 증조부·현조부가 이어진다', () => {
    stubWidth(true);
    render(<Page />);
    fireEvent.click(screen.getByRole('switch', { name: '윗세대 보기' }));
    expect(slotsIn(list('부모 1 계통'))).toEqual([
      1, 3, 7, 15, 16, 8, 17, 18, 4, 9, 19, 20, 10, 21, 22,
    ]);
  });

  it('실제 개체의 윗세대는 보이지 않는다', () => {
    stubWidth(true);
    render(<Page individualAt={1} />);
    expect(slotsIn(list('부모 1 계통'))).toEqual([1]);
    expect(within(list('부모 1 계통')).getByText('내 개체')).toBeTruthy();
  });

  it('최종 주자가 실제 개체면 트리처럼 주자만 보인다', () => {
    stubWidth(true);
    const { container } = render(<Page individualAt={0} />);
    expect(slotsIn(list('최종 주자'))).toEqual([0]);
    expect(screen.queryByRole('list', { name: '부모 1 계통' })).toBeNull();
    expect(within(container).queryByText('실제 개체 아래')).toBeNull();
  });

  it('트리로 바꿔 보고 다시 목록으로 돌아온다', () => {
    stubWidth(true);
    render(<Page />);
    fireEvent.click(screen.getByRole('radio', { name: '트리' }));
    expect(zoom()).not.toBeNull();
    expect(screen.queryByRole('list', { name: '부모 1 계통' })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: '목록' }));
    expect(zoom()).toBeNull();
  });

  it('넓은 화면은 트리만 보이고, 폭이 바뀌면 따라 바뀐다', async () => {
    const width = stubWidth(false);
    render(<Page />);
    expect(zoom()).not.toBeNull();
    expect(screen.queryByRole('radio', { name: '목록' })).toBeNull();
    await width.resize(true);
    expect(slotsIn(list('부모 1 계통'))).toEqual([1, 3, 4]);
  });
});
