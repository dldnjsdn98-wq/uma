/** 결과 인자 → 인자 평가 개체와 키운 정보 */
import { signal } from '@preact/signals';
import type { ResultFactor } from '@uma/domain/training';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  send: vi.fn<(type: string, payload: unknown) => Promise<unknown>>(),
  linkRaising: vi.fn<(id: string, raising: unknown) => Promise<void>>(),
}));
const state = signal<unknown>({});
const activeId = signal('r1');
vi.mock('@uma/runtime', () => ({ intents: { has: () => true, send: mocks.send } }));
vi.mock('./state.ts', () => ({
  state,
  activeId,
  activeLog: signal([]),
  canLinkRaising: () => true,
  linkRaising: mocks.linkRaising,
}));
vi.mock('./record-state.ts', () => ({
  recordState: async (id: string) => ({ id }),
  raisingOf: (s: unknown, individualId: string) => ({ from: s, individualId }),
}));
const R = await import('./result-factors.ts');

const rows = [
  { key: 'a', name: '스피드', stars: 3, color: 'blue', conflict: false },
  { key: 'b', name: '좋은 출발', stars: 2, color: 'white', conflict: true },
  { key: 'c', name: '별을 못 읽음', stars: null, color: 'white', conflict: false },
] satisfies ResultFactor[];
const factors = [
  { name: '스피드', stars: 3, colorCategory: 'stat', confidence: 90 },
  { name: '좋은 출발', stars: 2, confidence: 50 },
];
const at = (id: string, turn: number) => {
  activeId.value = id;
  state.value = { turns: [{ turn }], deck: { trainee: '100101' }, factors: [] };
};

beforeEach(() => {
  mocks.send.mockReset().mockResolvedValue({ individualId: 'new' });
  mocks.linkRaising.mockReset().mockResolvedValue();
});

describe('결과 인자 등록', () => {
  it('육성 끝이면 육성마의 카드로 등록하고 키운 정보를 붙인다. 한 기록에서 한 번', async () => {
    at('r1', 75);
    expect(await R.sendFactors(rows)).toBe('sent');
    expect(mocks.send).toHaveBeenCalledWith('factors.addIndividual', {
      factors,
      source: 'training',
      cardId: '100101',
    });
    expect(mocks.linkRaising).toHaveBeenCalledWith('new', {
      from: { id: 'r1' },
      individualId: 'new',
    });
    expect(R.resultSent.value).toBe(true);
    at('r2', 75);
    expect(R.resultSent.value).toBe(false);
  });

  it('육성 중에 본 인자는 누구의 것인지 모르므로 카드 없이 등록한다', async () => {
    at('r3', 40);
    expect(await R.sendFactors(rows)).toBe('sent');
    expect(mocks.send).toHaveBeenCalledWith('factors.addIndividual', {
      factors,
      source: 'training',
    });
    expect(mocks.linkRaising).not.toHaveBeenCalled();
    expect(R.resultSent.value).toBe(false);
  });

  it('키운 정보를 붙이지 못해도 등록은 남는다', async () => {
    at('r4', 75);
    mocks.linkRaising.mockRejectedValue(new Error('x'));
    expect(await R.sendFactors(rows)).toBe('unlinked');
    expect(R.resultSent.value).toBe(true);
  });

  it('등록하지 못하면 다시 누를 수 있다', async () => {
    at('r5', 75);
    mocks.send.mockRejectedValue(new Error('x'));
    await expect(R.sendFactors(rows)).rejects.toThrow();
    expect(R.resultSent.value).toBe(false);
  });
});
