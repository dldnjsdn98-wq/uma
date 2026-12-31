// @vitest-environment jsdom
/**
 * 편집은 화면이 들고 있던 값이 아니라 저장된 최신 값에서 고친다(D285 후속).
 * 화면을 그린 뒤 다른 탭이 다른 칸·설정을 바꾼 것처럼, 화면(ctx)은 그대로 두고 저장값만 바꾼다
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { buildAffinityIndex } from '@uma/domain/affinity';
import { evaluateTree, fillDraft, moveNode } from '@uma/domain/lineage';
import { initRuntime, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { toast } from '@uma/ui';
import { editDraft, history, plannerState, setSettings } from './actions.ts';
import type { PlannerCtx } from './context.ts';
import planner from './index.ts';
import { NodeDrawer } from './NodeDrawer.tsx';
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

const aptitudes = { turf: 7, dirt: 7, short: 7, mile: 7, middle: 7, long: 7 };
const cards = Array.from({ length: 8 }, (_, i) => ({
  id: String(100101 + i * 100),
  characterId: String(1001 + i),
  nameJa: '',
  aptitudes: { ...aptitudes, runner: 7, leader: 7, betweener: 7, chaser: 7 },
  display: { label: `말${i}`, name: `말${i}` },
}));
const card = (id: string) => cards.find((c) => c.id === id);
const noop = () => undefined;

const draftNow = () => plannerState.value.value.draft;
const at = (i: number) => draftNow().find((n) => n.index === i)!;
beforeEach(async () => {
  await plannerState.set({
    ...plannerState.value.value,
    base: null,
    // #0은 비어 있고 화면은 목표의 주자를 넣어 보인다
    draft: fillDraft([], 'middle').map((n) =>
      n.index >= 1 && n.index <= 6 ? { ...n, cardId: cards[n.index]!.id } : n,
    ),
  });
  history.clear();
});
afterEach(() => {
  cleanup();
  toast.clear();
});

/** 지금 저장값으로 그린 화면 문맥(그 뒤 저장값이 바뀌어도 그대로) */
function staleCtx(): PlannerCtx {
  const state = plannerState.value.value;
  const draft = state.draft.map((n) => (n.index === 0 ? { ...n, cardId: cards[0]!.id } : n));
  const evaluation = evaluateTree(draft, {
    card,
    isOwned: () => true,
    race: { surface: 'turf', distance: 2400, pace: '2' },
  });
  return {
    data: { affinityFile: { meta: { sources: [] } } },
    state,
    inputs: { output: 'middle', runner: cards[0] },
    cards,
    card,
    isOwned: () => true,
    individuals: [],
    individual: () => undefined,
    affinity: buildAffinityIndex({ items: [] }),
    evaluation,
    draft,
    editDraft: draft,
    previewing: false,
  } as unknown as PlannerCtx;
}
/** 다른 탭이 #5에 메모를 남긴다 */
const otherTab = () =>
  plannerState.set({
    ...plannerState.value.value,
    draft: draftNow().map((n) => (n.index === 5 ? { ...n, note: '다른 탭' } : n)),
  });
const settle = (fn: () => void) =>
  act(async () => {
    fn();
    await new Promise((r) => setTimeout(r, 0));
  });

describe('최신 값에서 편집', () => {
  it('노드 상세: 한 칸을 고쳐도 다른 칸의 새 변경이 남는다', async () => {
    render(<NodeDrawer ctx={staleCtx()} index={1} onClose={noop} onRecommend={noop} />);
    await otherTab();
    await settle(() => fireEvent.click(screen.getByLabelText('적인자 잠금')));
    expect(at(1).factorLocked).toBe(true);
    expect(at(5).note).toBe('다른 탭');
    expect(at(0).cardId).toBe(cards[0]!.id); // 화면에 보이던 주자도 함께 저장된다
  });

  it('노드 상세: 한 칸 복사도 최신 초안에서 한다', async () => {
    render(<NodeDrawer ctx={staleCtx()} index={1} onClose={noop} onRecommend={noop} />);
    await otherTab();
    await settle(() =>
      fireEvent.change(screen.getByLabelText('대상 칸'), { target: { value: '2' } }),
    );
    await settle(() => fireEvent.click(screen.getByRole('button', { name: '한 칸 복사' })));
    expect(at(2).cardId).toBe(cards[1]!.id);
    expect(at(5).note).toBe('다른 탭');
  });

  it('트리: 칸 이동도 최신 초안에서 한다', async () => {
    render(<TreeWorkspace ctx={staleCtx()} onOpen={noop} onImage={noop} onSlots={noop} />);
    await otherTab();
    await settle(() => fireEvent.click(screen.getAllByRole('button', { name: '이동' })[0]!));
    await settle(() => fireEvent.click(screen.getAllByRole('button', { name: '여기로' })[0]!));
    const moved = draftNow().filter((n) => n.index >= 1 && n.index <= 6);
    expect(moved.map((n) => n.cardId)).not.toEqual(cards.slice(1, 7).map((c) => c.id));
    expect(draftNow().some((n) => n.note === '다른 탭')).toBe(true);
    expect(toast.visible.value.map((t) => t.message)).toEqual([expect.stringMatching(/옮겼어요$/)]);
  });

  it('할 수 없는 편집은 이력을 남기지 않고 던진다', () => {
    const before = draftNow();
    expect(() =>
      editDraft(undefined, (d) => moveNode(d, 7, 1, { base: null, output: 'middle' })),
    ).toThrow(/move-empty/);
    expect(history.size()).toBe(0);
    expect(draftNow()).toBe(before);
  });

  it('설정에 더하는 편집은 지금 설정을 받는다', async () => {
    await setSettings({ required: ['1'] });
    await setSettings((s) => ({ required: [...s.required, '2'] }));
    expect(plannerState.value.value.settings.required).toEqual(['1', '2']);
  });
});
