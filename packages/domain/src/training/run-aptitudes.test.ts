import { describe, expect, it } from 'vitest';
import { replay } from './replay.ts';
import { cleanAptitudes, runAptitudes } from './run-aptitudes.ts';
import type { TrainingEntry, TrainingEntryBody } from './session-types.ts';

const card = {
  turf: 7,
  dirt: 1,
  short: 2,
  mile: 5,
  middle: 7,
  long: 4,
  runner: 1,
  leader: 7,
  betweener: 7,
  chaser: 5,
};
const red = (name: string, stars: number) => [
  { name: '스피드', stars: 3, category: 'stat' },
  { name, stars, category: 'aptitude' },
  { name: '직선 달인', stars: 2, category: 'skill' },
];

describe('이번 육성의 적성(T25)', () => {
  it('부모를 연결하지 않았고 고친 것도 없으면 카드 그대로다', () => {
    const r = runAptitudes(card, [null, null]);
    expect(r.values).toEqual(card);
    expect(new Set(Object.values(r.from))).toEqual(new Set(['card']));
  });
  it('부모와 조부모 여섯의 적성 인자를 더한다', () => {
    const six = [
      { factors: red('마일', 3), parents: [red('마일', 1), red('장거리', 3)] },
      { factors: red('장거리', 3), parents: [red('장거리', 1), red('더트', 1)] },
    ];
    const r = runAptitudes(card, six);
    // 마일 4★ = 2단계, 장거리 7★ = 3단계, 더트 1★ = 1단계
    expect([r.values.mile, r.values.long, r.values.dirt]).toEqual([7, 7, 2]);
    expect([r.from.mile, r.from.dirt, r.from.short]).toEqual(['factor', 'factor', 'card']);
  });
  it('모르는 사람이 있으면 A보다 낮은 칸은 적어도 그만큼이다', () => {
    const r = runAptitudes(card, [{ factors: red('마일', 1), parents: [] }, null]);
    expect(r.values.mile).toBe(6);
    expect([r.from.mile, r.from.long, r.from.turf]).toEqual(['least', 'least', 'card']);
    // 적성 인자를 못 찾았거나 둘로 읽힌 개체도 모르는 것이다
    const two = [...red('마일', 3), { name: '더트', stars: 3, category: 'aptitude' }];
    const odd = runAptitudes(card, [
      { factors: two, parents: [red('장거리', 1), red('장거리', 1)] },
      { factors: red('장거리', 1), parents: [red('장거리', 1), red('장거리', 1)] },
    ]);
    expect([odd.values.mile, odd.from.mile]).toEqual([5, 'least']);
  });
  it('고친 값이 먼저다', () => {
    const r = runAptitudes(card, [{ factors: red('마일', 3), parents: [] }, null], { mile: 4 });
    expect([r.values.mile, r.from.mile]).toEqual([4, 'edited']);
  });
  it('기록: 다른 육성마로 바꾸면 고친 적성은 쓰지 않고, 모양이 다른 값은 버린다', () => {
    let seq = 0;
    const E = (body: TrainingEntryBody) =>
      ({ key: `k${++seq}`, seq, at: 0, ...body }) as TrainingEntry;
    const log = [
      E({ kind: 'deck', deck: { trainee: '100101' } }),
      E({ kind: 'aptitudes', trainee: '100101', aptitudes: { mile: 8, long: 9 } }),
    ];
    expect(replay(log, {}).aptitudes).toEqual({ mile: 8 });
    const other = [...log, E({ kind: 'deck', deck: { trainee: '100201' } })];
    expect(replay(other, {}).aptitudes).toEqual({});
    expect(replay([], {}).aptitudes).toEqual({});
    expect(cleanAptitudes(null)).toEqual({});
    expect(cleanAptitudes({ mile: 'A', turf: 1.5, dirt: 1 })).toEqual({ dirt: 1 });
  });
});
