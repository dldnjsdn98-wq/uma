import { describe, expect, it } from 'vitest';
import { isFactorRun, replay, type TrainingEntry, type TrainingEntryBody } from './index.ts';

const run = (...bodies: TrainingEntryBody[]) =>
  replay(bodies.map((b, i) => ({ ...b, key: `m:${i}`, seq: i + 1, at: i }) as TrainingEntry));
const entries = (...rows: [turn: number, raceId: string][]): TrainingEntryBody => ({
  kind: 'race-entries',
  entries: rows.map(([turn, raceId]) => ({ turn, raceId })),
});

describe('출주표', () => {
  it('예전 기록에는 없다: 빈 목록과 null', () => {
    expect(run({ kind: 'deck', deck: { trainee: '100101' } })).toMatchObject({
      entries: [],
      purpose: null,
    });
  });

  it('턴마다 하나, 턴 순. 고치면 통째로 바뀐다', () => {
    const first = entries([33, '101101'], [20, '100201'], [33, '100301']);
    expect(run(first).entries).toEqual([
      { turn: 20, raceId: '100201' },
      { turn: 33, raceId: '100301' },
    ]);
    expect(run(first, entries([40, '100101'])).entries).toEqual([{ turn: 40, raceId: '100101' }]);
    expect(run(first, entries()).entries).toEqual([]);
  });

  it('모양이 다른 줄은 버린다', () => {
    const odd = [{ turn: 0, raceId: 'a' }, { turn: 1.5, raceId: 'a' }, { turn: 3 }, null];
    const body = (x: unknown) => ({ kind: 'race-entries', entries: x }) as TrainingEntryBody;
    expect(run(body([...odd, { turn: 4, raceId: 'b' }])).entries).toEqual([
      { turn: 4, raceId: 'b' },
    ]);
    expect(run(body(undefined)).entries).toEqual([]);
  });
});

describe('육성 목적', () => {
  const six = ['1', '2', '3', '4', '5', '6'];
  const other = ['1', '2', '3', '4', '5', '7'];
  const deck: TrainingEntryBody = { kind: 'deck', deck: { supports: six } };
  const purpose = (p: unknown) => ({ kind: 'set-purpose', purpose: p }) as TrainingEntryBody;

  it('뒤에 정한 것을 쓴다. 모르는 값은 정하지 않은 것이다', () => {
    expect(run(purpose('factor'), purpose('main')).purpose).toBe('main');
    expect(run(purpose('factor'), purpose(null)).purpose).toBeNull();
    expect(run(purpose('factor'), purpose('else')).purpose).toBeNull();
  });

  it('인자작인지는 정한 목적을 따르고, 정하지 않았으면 덱으로 짐작한다', () => {
    const factorDeck = { mainDeck: other, factorDeck: six };
    const mainDeck = { mainDeck: six, factorDeck: other };
    expect(isFactorRun(run(deck), factorDeck)).toBe(true);
    expect(isFactorRun(run(deck, purpose('main')), factorDeck)).toBe(false);
    expect(isFactorRun(run(deck, purpose('factor')), mainDeck)).toBe(true);
    expect(isFactorRun(run(deck, purpose('factor'), purpose(null)), mainDeck)).toBe(false);
  });
});
