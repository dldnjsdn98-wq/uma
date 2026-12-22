import { describe, expect, it } from 'vitest';
import type { FactorEntry, FactorRerollRound } from '@uma/schema/factors';
import { buildFactorCatalog } from './catalog.ts';
import { compareReroll } from './reroll.ts';

const catalog = buildFactorCatalog({
  skills: [],
  details: [],
  catalog: { items: [], raceNames: [] },
});
const round = (
  n: number,
  factors: [string, 1 | 2 | 3 | null, Partial<FactorEntry>?][],
  complete = true,
): FactorRerollRound => ({
  round: n,
  complete,
  source: 'manual',
  updatedAt: '',
  factors: factors.map(([name, stars, more], i) => ({
    id: `${n}-${i}`,
    name,
    stars,
    reviewed: true,
    sources: [],
    ...more,
  })),
});
const required = [
  { name: '스피드', stars: 3 as const },
  { name: '중거리', stars: 2 as const },
];

describe('compareReroll', () => {
  it('많이 채운 순, 같으면 부족한 별이 적은 순. 같은 결과는 같은 순위', () => {
    const r = compareReroll(
      [
        round(0, [['스피드', 1]]),
        round(1, [
          ['스피드', 2],
          ['중거리', 2],
        ]),
        round(2, [['스피드', 3]]),
        round(3, [
          ['스피드', 3],
          ['중거리', 1],
        ]),
        round(4, [
          ['스피드', 2],
          ['중거리', 3],
        ]),
      ],
      required,
      catalog,
    );
    expect(r.map((x) => [x.round, x.rank, x.met, x.lacking])).toEqual([
      [1, 1, 1, 1],
      [3, 1, 1, 1],
      [4, 1, 1, 1],
      [2, 4, 1, 2],
      [0, 5, 0, 4],
    ]);
  });

  it('덜 읽은 회차는 다 채웠어도 순위가 없고 뒤에 둔다', () => {
    const full: [string, 3][] = [
      ['스피드', 3],
      ['중거리', 3],
    ];
    const r = compareReroll([round(0, full, false), round(1, [])], required, catalog);
    expect(r.map((x) => [x.round, x.rank, x.met])).toEqual([
      [1, 1, 0],
      [0, null, 2],
    ]);
  });

  it('부족한 목표를 없음·별 부족·모름으로 나누고, 이름 표기 차이는 같은 인자로 본다', () => {
    const [r] = compareReroll(
      [
        round(0, [
          [' 스피드', 2, { reviewed: false }],
          ['파워', 3, { conflict: true }],
          ['근성', null],
        ]),
      ],
      ['스피드', '파워', '근성', '지능'].map((name) => ({ name, stars: 3 as const })),
      catalog,
    );
    expect(r!.goals.map((g) => [g.name, g.status, g.actual])).toEqual([
      ['스피드', 'short', 2],
      ['파워', 'unknown', null],
      ['근성', 'unknown', null],
      ['지능', 'missing', 0],
    ]);
    expect(r).toMatchObject({ met: 0, unreviewed: 1 });
  });

  it('기준이 없으면 순위 없이 회차 순서대로 둔다', () => {
    const r = compareReroll([round(2, []), round(0, [])], [], catalog);
    expect(r.map((x) => [x.round, x.rank])).toEqual([
      [0, null],
      [2, null],
    ]);
  });
});
