import { describe, expect, it } from 'vitest';
import type { Race } from '@uma/schema/data';
import {
  findRace,
  isFactorRun,
  lastEntries,
  raceTable,
  replay,
  withEntry,
  type TrainingEntry,
  type TrainingEntryBody,
} from './index.ts';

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

describe('출주표를 고칠 목록', () => {
  const race = (id: string, over: Partial<Race>, ...turns: number[]) =>
    ({
      id,
      nameKo: id,
      grade: 'G1',
      terrain: 'turf',
      distance: 1600,
      schedule: turns.map((t) => ({
        year: Math.floor((t - 1) / 24) + 1,
        month: Math.floor(((t - 1) % 24) / 2) + 1,
        half: ((t - 1) % 2) + 1,
      })),
      ...over,
    }) as Race;
  const RACES = [
    race('op', { grade: 'OP' }, 20, 30),
    race('g3', { grade: 'G3' }, 30),
    race('g1', {}, 30, 54),
    race('dirt', { terrain: 'dirt' }, 30, 60),
    race('long', { distance: 3000 }, 44),
    race('early', {}, 12),
  ];
  const aptitudes = { turf: 7, dirt: 1, short: 1, mile: 8, middle: 7, long: 6 };
  const table = (...a: Parameters<typeof raceTable> extends [unknown, ...infer R] ? R : never) =>
    raceTable(RACES, ...a).map((x) => [x.turn, x.races.map((r) => r.id), x.picked]);

  it('적성에 맞는 G1~G3만 턴 순, 등급 순으로. 데뷔 전 턴은 없다', () => {
    expect(table([], { aptitudes })).toEqual([
      [30, ['g1', 'g3'], null],
      [54, ['g1'], null],
    ]);
  });

  it('거르기를 풀면 나머지도 나온다. 육성마를 모르면 적성으로 거르지 않는다', () => {
    expect(table([], { aptitudes, minor: true }).map((x) => x[1])).toEqual([
      ['op'],
      ['g1', 'g3', 'op'],
      ['g1'],
    ]);
    expect(table([]).map((x) => x[0])).toEqual([30, 44, 54, 60]);
  });

  it('고른 레이스는 거르기와 관계없이 보인다. 자료에 없는 것도 줄은 남긴다', () => {
    const picked = [
      { turn: 40, raceId: 'gone' },
      { turn: 60, raceId: 'dirt' },
    ];
    expect(table(picked, { aptitudes }).filter((x) => x[2])).toEqual([
      [40, [], 'gone'],
      [60, ['dirt'], 'dirt'],
    ]);
  });

  it('한 턴만 바꾸거나 뺀다', () => {
    const a = withEntry([{ turn: 54, raceId: 'g1' }], 30, 'g3');
    expect(a.map((e) => e.raceId)).toEqual(['g3', 'g1']);
    expect(withEntry(a, 30, 'g1').map((e) => e.raceId)).toEqual(['g1', 'g1']);
    expect(withEntry(a, 54, null)).toEqual([{ turn: 30, raceId: 'g3' }]);
  });
});

describe('지난 육성에서 불러오기', () => {
  const past = (day: number, trainee: string, ...bodies: TrainingEntryBody[]) => ({
    createdAt: `2026-12-${day}T00:00:00Z`,
    trainee,
    log: bodies.map((b, i) => ({ ...b, key: `m:${i}`, seq: i + 1, at: i }) as TrainingEntry),
  });
  it('같은 육성마의 가장 최근 것. 비어 있는 것과 다른 육성마의 것은 건너뛴다', () => {
    const runs = [
      past(11, '100101', entries([30, 'old'])),
      past(13, '100101', entries([30, 'first']), entries([31, 'last'])),
      past(14, '100101', entries([30, 'x']), entries()),
      past(15, '100101'),
      past(16, '100201', entries([30, 'other'])),
    ];
    expect(lastEntries(runs, '100101')).toEqual([{ turn: 31, raceId: 'last' }]);
    expect(lastEntries(runs, '100301')).toBeNull();
    expect(lastEntries(runs, null)).toBeNull();
  });
});

describe('이름과 턴으로 레이스 찾기', () => {
  const race = (id: string, nameKo: string, slot: [number, number, number], aliases?: string[]) =>
    ({
      id,
      nameKo,
      ...(aliases ? { aliases } : {}),
      schedule: [{ year: slot[0], month: slot[1], half: slot[2] }],
    }) as unknown as Race;
  const list = [
    race('402001', '제비꽃 스테이크스', [2, 2, 2]),
    race('408801', '부용꽃 스테이크스', [1, 9, 2], ['제비꽃 스테이크스']),
    race('202501', '올 커머스', [2, 9, 2], ['올커머']),
  ];
  it('같은 표기도 턴으로 가른다', () => {
    expect(findRace(list, '제비꽃 스테이크스', 18)?.id).toBe('408801'); // 주니어급 9월 후반
    expect(findRace(list, '제비꽃 스테이크스', 28)?.id).toBe('402001'); // 클래식급 2월 후반
    expect(findRace(list, '부용꽃스테이크스', 18)?.id).toBe('408801');
    expect(findRace(list, '올커머', 42)?.id).toBe('202501');
  });
  it('그 턴에 없으면 본래 이름이 같은 것만, 모르는 이름은 null', () => {
    expect(findRace(list, '제비꽃 스테이크스', 60)?.id).toBe('402001');
    expect(findRace(list, '올커머', 60)).toBeNull();
    expect(findRace(list, '모름', 18)).toBeNull();
    expect(findRace(list, '', 18)).toBeNull();
  });
});
