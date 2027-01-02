/** 계승 전용 표시(B12)만으로는 적성이 바뀌지 않고, 부모로 직접 연결한 뒤에만 다시 계산한다 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Signal } from '@preact/signals';
import type { FactorIndividual } from '@uma/schema/factors';

vi.mock('@uma/workers/vision', () => ({}));
vi.mock('@uma/workers/ocr', () => ({}));
vi.mock('@uma/feature-factors/selectors', async () => {
  const { signal } = await import('@preact/signals');
  const list = signal<object[]>([]);
  return {
    factorIndividuals: {
      list,
      byId: (id: string) => list.value.find((x) => (x as { id: string }).id === id),
    },
    factorRaisings: { byId: () => undefined },
  };
});

const { catalog } = await import('./data.ts');
const { activeId, activeLog, editDeck, linkParent, state } = await import('./state.ts');
const { aptitudesNow } = await import('./run-aptitudes.ts');
const { factorIndividuals } = await import('@uma/feature-factors/selectors');
const individuals = factorIndividuals.list as Signal<readonly FactorIndividual[]>;

const card = {
  ...{ turf: 7, dirt: 1, short: 2, mile: 5, middle: 7, long: 4 },
  ...{ runner: 1, leader: 7, betweener: 7, chaser: 5 },
};
const parent = {
  id: 'p1',
  name: '부모',
  cardId: '100201',
  factors: [{ id: 'r', name: '마일', stars: 3, reviewed: true, category: 'aptitude', sources: [] }],
} as unknown as FactorIndividual;

beforeEach(() => {
  // 저장은 보지 않는다(늦은 저장이 돌지 않게 시계를 멈춘다)
  vi.useFakeTimers();
  activeId.value = 'r1';
  catalog.value = { card: () => ({ aptitudes: card }) } as never;
  activeLog.value = [];
  individuals.value = [parent];
});

describe('계승 전용 표시와 이번 육성의 적성', () => {
  it('표시를 켜도 카드 그대로고, 연결하면 그때 오른다', () => {
    editDeck({ trainee: '100101', parents: ['100201', null] });
    expect(aptitudesNow.value?.values).toEqual(card);
    const before = state.value;
    individuals.value = [{ ...parent, inheritOnly: true }];
    expect(state.value).toEqual(before);
    expect(state.value.parentLinks).toEqual([null, null]);
    expect(aptitudesNow.value?.values).toEqual(card);

    linkParent(0, 'p1');
    const linked = aptitudesNow.value?.values;
    expect(linked?.mile).toBeGreaterThan(card.mile);
    // 연결한 뒤에 표시를 꺼도 같다
    individuals.value = [parent];
    expect(aptitudesNow.value?.values).toEqual(linked);
  });
});
