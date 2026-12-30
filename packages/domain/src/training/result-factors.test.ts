import { describe, expect, it } from 'vitest';
import { resultFactors, type ResultFactor } from './result-factors.ts';
import type { TrainingEntry } from './session-types.ts';

type Row = [name: string | null, stars: 1 | 2 | 3, color?: 'blue' | 'red' | 'green'];
const OWN: Row[] = [
  ['스태미나', 3, 'blue'],
  ['마일', 2, 'red'],
  ['열화의 세례', 3, 'green'],
  ['오사카배', 3],
  ['직선 달인', 2],
];
const PARENT: Row[] = [
  ['스피드', 3, 'blue'],
  ['선행', 1, 'red'],
  ['Never Say Never', 2, 'green'],
  ['직선 달인', 2],
];
const GRAND: Row[] = [
  ['파워', 1, 'blue'],
  ['중거리', 3, 'red'],
  ['정열의 바람', 1, 'green'],
  ['터다지기', 1],
];

/** 스크롤 한 번씩 읽은 줄 → 기록과 상태의 인자 */
function read(...parts: (Row[] | 'hud')[]) {
  const log: TrainingEntry[] = [];
  const factors: ResultFactor[] = [];
  parts.forEach((p, s) => {
    if (p === 'hud') {
      log.push({ key: `h${s}`, seq: log.length + 1, at: 0, kind: 'hud' } as TrainingEntry);
      return;
    }
    p.forEach(([name, stars, color = 'white'], i) => {
      const key = `c1:factor:factor:s${s}:${i}`;
      factors.push({ key, name, stars, color, conflict: false } as ResultFactor);
      log.push({ key, seq: log.length + 1, at: 0, kind: 'factor' } as unknown as TrainingEntry);
    });
  });
  const r = resultFactors(factors, log);
  return { people: r.people.map((g) => g.map((f) => f.name)), dropped: r.dropped };
}
const names = (rows: Row[]) => rows.map((r) => r[0]);

describe('결과 인자를 사람마다 나누기', () => {
  it('한 화면에 이어 나온 부모의 인자는 뺀다', () => {
    expect(read([...OWN, ...PARENT])).toEqual({ people: [names(OWN)], dropped: 0 });
  });

  it('육성 중에 본 인자는 결과가 아니다', () => {
    expect(read(PARENT, 'hud').people).toEqual([]);
    expect(read(PARENT, 'hud', OWN).people).toEqual([names(OWN)]);
  });

  it('다른 우마무스메로 넘어가 본 것은 따로 둔다', () => {
    expect(read(OWN, PARENT).people).toEqual([names(OWN), names(PARENT)]);
  });

  it('본인의 부모로 나온 사람은 후보에서 뺀다', () => {
    expect(read([...OWN, ...PARENT], PARENT).people).toEqual([names(OWN)]);
  });

  it('다시 본 사람은 합치고 새로 읽은 줄만 더한다', () => {
    expect(read(OWN, PARENT, [...OWN, ['터다지기', 1]]).people).toEqual([
      [...names(OWN), '터다지기'],
      names(PARENT),
    ]);
  });

  it('끊긴 스크롤은 겹치는 줄이 있을 때만 잇고, 모르면 빼고 센다', () => {
    const more: Row[] = [
      ['오사카배', 3],
      ['직선 달인', 2],
      ['터다지기', 1],
    ];
    expect(read(OWN, more).people).toEqual([[...names(OWN), '터다지기']]);
    expect(read(OWN, [['집중력', 2]])).toEqual({ people: [names(OWN)], dropped: 1 });
  });

  it('끊긴 뒤 거꾸로 올려 읽어도 본인을 부모로 보지 않는다', () => {
    const [blue, red, green, ...whites] = OWN;
    expect(read(OWN, [...whites, blue!, red!, green!]).people).toEqual([names(OWN)]);
    expect(read([...OWN, ...PARENT], [...PARENT, ...OWN]).people).toEqual([names(OWN)]);
    expect(read(PARENT, [...OWN, ...PARENT]).people).toEqual([names(OWN)]);
  });

  it('조부모까지 내려 읽은 뒤 본인으로 바로 올라가도 본인을 부모로 보지 않는다(D423)', () => {
    const down = [...OWN, ...PARENT, ...GRAND];
    expect(read(down, [...GRAND, ...OWN]).people).toEqual([names(OWN)]);
    // 위아래로 여러 번 오가도 끝나고 본인만 남는다
    expect(read(down, [...GRAND, ...PARENT, ...OWN], [...GRAND, ...OWN, ...GRAND]).people).toEqual([
      names(OWN),
    ]);
  });

  it('청·적이 같아도 녹이 다르면 다른 사람이다', () => {
    const other: Row[] = [OWN[0]!, OWN[1]!, ['Never Say Never', 2, 'green'], ['집중력', 2]];
    expect(read([...OWN, ...other]).people).toEqual([names(OWN)]);
  });

  it('청인자를 못 알아봐도 적인자가 또 나오면 나눈다', () => {
    expect(read([...OWN, ...PARENT.slice(1)]).people).toEqual([names(OWN)]);
  });
});
