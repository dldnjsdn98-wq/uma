import { describe, expect, it } from 'vitest';
import type { Draft } from '@uma/domain/lineage';
import type { Alternative } from '@uma/domain/lineage-search';
import type { PlannerCtx } from './context.ts';
import { planView, treeShows, type Objective } from './result-model.ts';

const card = (id: string) => ({ id, characterId: id });
const ctx = { card, isOwned: () => true, individual: () => undefined } as unknown as PlannerCtx;
const slots = ['r', 'p1', 'p2', 'g1', 'g2', 'g3', 'g4'];
const alt = {
  slots,
  plan: { nodes: [], registered: [], rentalStages: [], rentalLocks: {} },
} as unknown as Alternative;
const draft = (cards: readonly string[]) =>
  cards.map((cardId, index) => ({ index, cardId })) as unknown as Draft;

describe('트리가 결과를 보이고 있는지', () => {
  it('6칸이 같으면 그렇고, 한 칸을 바꾸거나 비우면 아니다', () => {
    expect(treeShows(ctx, draft(slots), alt)).toBe(true);
    expect(treeShows(ctx, draft(slots.with(5, 'x')), alt)).toBe(false);
    expect(treeShows(ctx, draft(['r', '', '', '', '', '', '']), alt)).toBe(false);
  });
});

describe('새로 육성할 순서', () => {
  it('조부모부터 부모 순서다', () => {
    const objective = { coverage: () => [] } as unknown as Objective;
    expect(planView(ctx, objective, alt).fresh.map((f) => f.slot)).toEqual([3, 4, 5, 6, 1, 2]);
  });
});
