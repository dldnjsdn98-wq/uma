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
const activeLog = signal<unknown[]>([]);
vi.mock('@uma/runtime', () => ({ intents: { has: () => true, send: mocks.send } }));
vi.mock('./state.ts', () => ({
  state,
  activeId,
  activeLog,
  canLinkRaising: () => true,
  linkRaising: mocks.linkRaising,
}));
vi.mock('./data.ts', () => ({ names: { card: (id: string) => `카드${id}` } }));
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

describe('버블의 결과 등록(T19b)', () => {
  type F = [string, 'blue' | 'red' | 'white', (1 | 2 | 3 | null)?];
  /** 사람마다 읽은 줄 */
  const read = (id: string, turn: number, people: F[][], ended = false) => {
    const factors = people.flatMap((rows, s) =>
      rows.map(([name, color, stars = 2], i) => ({
        key: `c:f:s${s}:${i}`,
        name,
        color,
        stars,
        conflict: false,
      })),
    );
    at(id, turn);
    state.value = { ...(state.value as object), factors, ended };
    activeLog.value = factors.map((f, i) => ({ key: f.key, kind: 'factor', seq: i + 1 }));
  };
  const me: F[] = [
    ['스피드', 'blue', 3],
    ['마일', 'red'],
    ['좋은 출발', 'white'],
    ['직선 달인', 'white'],
  ];
  const other: F[] = [
    ['파워', 'blue'],
    ['중거리', 'red'],
  ];

  it('마지막 턴까지 읽었거나 사용자가 끝냈을 때만 권한다', () => {
    read('b1', 40, [me]);
    expect(R.resultOffer.value).toBeNull();
    read('b1', 40, [me], true);
    expect(R.resultOffer.value?.people).toHaveLength(1);
    read('b1', 75, [me]);
    expect(R.resultOffer.value).toEqual({
      trainee: '카드100101',
      people: [
        {
          id: 'c:f:s0:0',
          heads: [
            { name: '스피드', stars: 3, color: 'blue' },
            { name: '마일', stars: 2, color: 'red' },
          ],
          whites: 2,
        },
      ],
      dropped: 0,
    });
  });

  it('고른 사람만 한 번 등록하고, 앱 화면도 등록한 것으로 본다', async () => {
    read('b2', 75, [me, other]);
    const id = R.resultOffer.value!.people[1]!.id;
    const both = [R.sendPerson(id), R.sendPerson(id)];
    expect(R.resultOffer.value!.state).toBe('sending');
    await Promise.all(both);
    await R.sendPerson(id);
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.send.mock.calls[0]![1]).toMatchObject({
      factors: [{ name: '파워' }, { name: '중거리' }],
    });
    expect(R.resultOffer.value!.state).toBe('sent');
    expect(R.resultSent.value).toBe(true);
  });

  it('목록에 없는 사람이면 보내지 않는다. 실패하면 알리고 다시 누를 수 있다', async () => {
    read('b3', 75, [me]);
    await R.sendPerson('없음');
    expect(mocks.send).not.toHaveBeenCalled();
    mocks.send.mockRejectedValueOnce(new Error('x'));
    const id = R.resultOffer.value!.people[0]!.id;
    await R.sendPerson(id);
    expect(R.resultOffer.value!.state).toBe('failed');
    await R.sendPerson(id);
    expect(R.resultOffer.value!.state).toBe('sent');
  });

  it('닫으면 그 육성에서만 사라진다', () => {
    read('b4', 75, [me]);
    R.closeResult();
    expect(R.resultOffer.value).toBeNull();
    read('b5', 75, [me]);
    expect(R.resultOffer.value).not.toBeNull();
  });
});
