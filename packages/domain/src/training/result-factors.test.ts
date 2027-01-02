import { describe, expect, it } from 'vitest';
import { entryFromRecognition } from './events.ts';
import { replay } from './replay.ts';
import { resultFactors, type ResultFactor } from './result-factors.ts';
import type { TrainingEntry } from './session-types.ts';

/** line = 그 스크롤에서 몇 번째 줄 높이인지 */
type Row = [
  name: string | null,
  stars: 1 | 2 | 3 | null,
  color?: 'blue' | 'red' | 'green' | 'white',
  line?: number,
];
/** 육성 끝 `인자획득` 화면에서 읽은 줄 */
const result = (...rows: Row[]) => ({ rows });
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
function group(...parts: (Row[] | { rows: Row[] } | 'hud')[]) {
  const log: TrainingEntry[] = [];
  const factors: ResultFactor[] = [];
  parts.forEach((p, s) => {
    if (p === 'hud') {
      log.push({ key: `h${s}`, seq: log.length + 1, at: 0, kind: 'hud' } as TrainingEntry);
      return;
    }
    const own = !Array.isArray(p);
    (own ? p.rows : p).forEach(([name, stars, color = 'white', line], i) => {
      const key = `c1:factor:factor:s${s}:${i}`;
      factors.push({
        ...({ key, name, stars, color, conflict: false } as ResultFactor),
        ...(own && { own }),
        ...(line !== undefined && { line }),
      });
      log.push({ key, seq: log.length + 1, at: 0, kind: 'factor' } as unknown as TrainingEntry);
    });
  });
  return resultFactors(factors, log);
}
/** 이름만 */
function read(...parts: Parameters<typeof group>) {
  const r = group(...parts);
  return { people: r.people.map((g) => g.map((f) => f.name)), dropped: r.dropped };
}
const names = (rows: Row[]) => rows.map((r) => r[0]);
/** 이름·별·색까지. 줄의 차례는 보지 않는다 */
const whole = (
  rows: readonly { name: string | null; stars: number | null; color: string | null }[],
) => rows.map((f) => `${f.name}★${f.stars} ${f.color}`).sort();
const wholeRows = (rows: Row[]) =>
  whole(rows.map(([name, stars, color = 'white']) => ({ name, stars, color })));
const at = ([name, stars, color = 'white']: Row, line: number): Row => [name, stars, color, line];
/** 한 줄에 하나씩인 목록(인자획득)의 줄 높이. top = 맨 윗줄의 높이 */
const listed = (rows: Row[], top = 0) => rows.map((r, i) => at(r, top + i));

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

  it('첫 줄의 적인자가 청인자보다 먼저 읽혀도 한 사람이다(D504)', () => {
    // 사람 사이는 한 줄보다 멀다
    const flip = ([blue, red, green, white, ...rest]: Row[], top = 0) => [
      at(red!, top),
      at(blue!, top + 0.01),
      at(white!, top + 1),
      at(green!, top + 1.01),
      ...rest.map((r, i) => at(r, top + 2 + Math.floor(i / 2))),
    ];
    const people = (...parts: Parameters<typeof read>) =>
      read(...parts).people.map((g) => [...g].sort());
    expect(people([...flip(OWN), ...flip(PARENT, 4.7)])).toEqual([names(OWN).sort()]);
    expect(people([...OWN, ...flip(PARENT, 4.7)])).toEqual([names(OWN).sort()]);
    expect(people([...flip(OWN), ...PARENT])).toEqual([names(OWN).sort()]);
  });

  it('인자획득 화면의 줄은 읽은 순서와 상관없이 모두 본인의 것이다(D504)', () => {
    const [blue, red, green, ...whites] = OWN;
    // 패널이 첫 줄을 덮어 나중에 읽었다
    expect(read('hud', result(...whites, green!, red!, blue!))).toEqual({
      people: [[...names(whites), green![0], red![0], blue![0]]],
      dropped: 0,
    });
    // 이어서 본 계승 상세의 본인과 합치고 부모는 뺀다
    expect(read('hud', result(...OWN), [...OWN, ['터다지기', 1], ...PARENT]).people).toEqual([
      [...names(OWN), '터다지기'],
    ]);
  });

  it('인자를 재획득해 목록이 바뀌었으면 섞지 않는다(D504)', () => {
    const again: Row[] = [['지능', 1, 'blue'], OWN[1]!, OWN[2]!, ['집중력', 2]];
    expect(read(result(...OWN), result(...again)).people).toEqual([names(OWN), names(again)]);
  });

  const [HEADS, WHITES] = [OWN.slice(0, 3), OWN.slice(3)];
  const OTHER: Row[] = [
    ['집중력', 2],
    ['터다지기', 1],
  ];

  it('인자획득에서 스크롤이 끊겨 흰 인자만 이어져도 본인에게 남긴다(D504)', () => {
    expect(read(result(...HEADS), result(...WHITES))).toEqual({ people: [names(OWN)], dropped: 0 });
    expect(read(result(...OWN), result(...OTHER), [...OWN, ...PARENT])).toEqual({
      people: [[...names(OWN), ...names(OTHER)]],
      dropped: 0,
    });
    // 흰 인자부터 읽다 끊기고 청·적·녹이 나왔다
    expect(read(result(...WHITES), result(...HEADS)).people).toEqual([
      [...names(WHITES), ...names(HEADS)],
    ]);
    // 재획득한 뒤에 끊겼으면 새 회차의 것이다
    const again: Row[] = [['지능', 1, 'blue'], ...HEADS.slice(1)];
    expect(read(result(...OWN), result(...again), result(...OTHER)).people).toEqual([
      names(OWN),
      [...names(again), ...names(OTHER)],
    ]);
  });

  it('끊긴 흰 인자의 별이 지금 회차와 다르면 다른 회차의 것이라 뺀다(D504)', () => {
    const others = WHITES.map(([name, stars]): Row => [name, stars === 1 ? 2 : 1]);
    expect(read(result(...OWN), result(...others))).toEqual({
      people: [names(OWN)],
      dropped: others.length,
    });
  });

  it('인자획득으로 안 본인은 계승 상세를 거꾸로 올려 읽어도 부모로 바뀌지 않는다(D504)', () => {
    expect(read(result(...OWN), [...PARENT, ...OWN]).people).toEqual([names(OWN)]);
    expect(read(result(...OWN), [...GRAND, ...PARENT, ...OWN]).people).toEqual([names(OWN)]);
    expect(
      read(result(...OWN), [...GRAND, ...PARENT, ...OWN], [...PARENT, ...GRAND]).people,
    ).toEqual([names(OWN)]);
  });

  it('계승 상세를 먼저 보고 인자획득을 나중에 봐도 본인은 하나다(D504)', () => {
    expect(read([...OWN, ...PARENT], result(...OWN)).people).toEqual([names(OWN)]);
    // 거꾸로 올려 읽어 부모로 봤던 본인도 바로잡는다
    expect(read([...GRAND, ...PARENT, ...OWN], result(...OWN)).people).toEqual([names(OWN)]);
  });

  it('재획득한 회차의 청·적·녹이 같아도 흰 인자를 섞지 않는다(D504)', () => {
    const again = [...HEADS, ...OTHER];
    const both = [names(OWN), names(again)];
    expect(read(result(...OWN), result(...again)).people).toEqual(both);
    // 이어서 본 계승 상세는 그 회차에 붙는다
    expect(read(result(...OWN), result(...again), [...again, ...PARENT]).people).toEqual(both);
    expect(read(result(...OWN), [...again, ...PARENT]).people).toEqual(both);
    // 같은 회차를 다시 본 것은 하나다
    expect(read(result(...OWN), result(...again), result(...OWN)).people).toEqual(both);
  });

  it('흰 인자가 많이 겹쳐도 같은 줄의 인자가 다르면 다른 회차다(D504)', () => {
    const whites = ['가', '나', '다', '라', '마'].map((n): Row => [n, 1]);
    const first = [...HEADS, ...whites];
    // 하나가 빠지고 하나가 늘었다
    const again = [...HEADS, ...whites.slice(0, 3), whites[4]!, ['바', 1] as Row];
    expect(read(result(...listed(first)), result(...listed(again, 7))).people).toEqual([
      names(first),
      names(again),
    ]);
    // 줄 높이의 기준은 스크롤마다 다르다. 못 읽은 줄이 있어도 같은 줄끼리 견준다
    const some = listed([...first, ['바', 1]], -4).filter((_, i) => i !== 3);
    expect(read(result(...listed(first)), result(...some)).people).toEqual([
      [...names(first), '바'],
    ]);
  });

  /** 청·적·녹과, 그 아래 정한 줄(3부터)의 흰 인자만 읽은 인자획득 */
  const seenAt = (...whites: [line: number, name: string, stars: 1 | 2 | 3 | null][]) =>
    result(...listed(HEADS), ...whites.map(([line, n, stars]) => at([n, stars], line)));

  it('별을 못 읽은 줄이 확정된 별을 지우지 않아 다음 회차와 섞이지 않는다(D504)', () => {
    expect(
      read(seenAt([3, '가', 1]), seenAt([3, '가', null]), seenAt([3, '가', 2], [4, '나', 1]))
        .people,
    ).toEqual([
      [...names(HEADS), '가'],
      [...names(HEADS), '가', '나'],
    ]);
  });

  it('줄 번호로 견줄 수 없는 흰 인자도 별이 다르면 다른 회차다(D504)', () => {
    // '나'는 스크롤이 끊긴 뒤에 읽어 줄 번호를 모른다
    expect(
      read(seenAt([3, '가', 1]), result(['나', 1]), seenAt([3, '가', 1], [4, '나', 2])).people,
    ).toHaveLength(2);
  });

  it('같은 흰 인자가 다른 줄로 밀렸으면 다른 회차다(D504)', () => {
    expect(read(seenAt([3, '가', 1]), seenAt([5, '가', 1])).people).toHaveLength(2);
  });

  it('따로 읽은 줄들을 함께 다시 읽으면 한 회차로 합친다(D504)', () => {
    const [three, four] = [
      [3, '가', 1],
      [4, '나', 1],
    ] as const;
    expect(
      read(seenAt([...three]), seenAt([...four]), seenAt([...three], [...four])).people,
    ).toEqual([[...names(HEADS), '가', '나']]);
    expect(
      read(
        seenAt([...three]),
        seenAt([...four]),
        seenAt([5, '다', 1]),
        seenAt([...three], [...four], [5, '다', 1]),
      ).people,
    ).toEqual([[...names(HEADS), '가', '나', '다']]);
    // 청·적·녹만 다시 본 것은 두 회차가 같다는 근거가 아니다
    expect(read(seenAt([...three]), seenAt([...four]), seenAt()).people).toHaveLength(2);
    // 서로 어긋나는 두 회차는 둘 다와 맞는 줄을 읽어도 합치지 않는다
    expect(
      read(
        seenAt([...three], [5, '다', 1]),
        seenAt([...three], [...four], [5, '라', 1]),
        seenAt([...three], [...four]),
      ).people,
    ).toEqual([
      [...names(HEADS), '가', '다'],
      [...names(HEADS), '가', '나', '라'],
    ]);
  });

  it('흰 인자만 먼저 본 뒤 상세와 인자획득을 이어 봐도 본인은 하나다(D504)', () => {
    const people = (...parts: Parameters<typeof read>) =>
      read(...parts).people.map((g) => [...g].sort());
    const own = [names(OWN).sort()];
    for (const detail of [
      [...OWN, ...PARENT],
      [...PARENT, ...OWN],
      [...GRAND, ...PARENT, ...OWN],
    ])
      expect(people(result(...WHITES), detail, result(...OWN))).toEqual(own);
    // 부모도 가진 흰 인자 하나로는 누구인지 정하지 않는다
    expect(people([...PARENT, ...OWN], result(OWN[4]!), result(...OWN))).toEqual(own);
    // 인자획득에서 몇 줄만 읽고 상세로 넘어갔다
    expect(people(result(OWN[0]!, OWN[3]!), [...OWN, ...PARENT])).toEqual(own);
  });

  const wholePeople = (...parts: Parameters<typeof group>) => group(...parts).people.map(whole);

  it('흰 인자만 본 회차에 부모가 흰 인자 하나로 붙지 않는다(D504)', () => {
    const fragment = [PARENT[0]!, PARENT[3]!];
    expect(wholePeople(result(...WHITES), [...fragment, ...OWN], result(...OWN))).toEqual([
      wholeRows(OWN),
    ]);
    // 상세를 먼저 봤어도, 본인을 아직 못 봤어도 부모를 본인으로 정하지 않는다
    expect(wholePeople(fragment, result(...WHITES))).toEqual([wholeRows(fragment)]);
    expect(wholePeople(fragment, result(...WHITES), result(...OWN))).toEqual([
      wholeRows(fragment),
      wholeRows(OWN),
    ]);
    // 회차의 녹인자만 알아도 마찬가지다: 겹치는 청·적·녹이 없다
    const green = [OWN[2]!, OWN[4]!];
    expect(wholePeople(result(...green), fragment)).toEqual([
      wholeRows(green),
      wholeRows(fragment),
    ]);
    expect(wholePeople(fragment, result(...green))).toEqual([
      wholeRows(fragment),
      wholeRows(green),
    ]);
  });

  it('청·적이 같은 부모와 본인을 가를 수 없으면 더 읽을 때까지 합치지 않는다(D504)', () => {
    const alike: Row[] = [OWN[0]!, OWN[1]!, PARENT[2]!, ...OTHER];
    const few = result(OWN[0]!, OWN[1]!);
    expect(wholePeople([...OWN, ...alike], few)).toEqual([
      wholeRows(OWN),
      wholeRows([OWN[0]!, OWN[1]!]),
    ]);
    expect(wholePeople([...OWN, ...alike], few, result(...OWN))).toEqual([wholeRows(OWN)]);
  });

  it('흰 인자의 별이 다른 상세와 인자획득은 다른 회차다(D504)', () => {
    const run = (stars: 1 | 2): Row[] => [...HEADS, ['가', stars], ['나', 1]];
    const both = [wholeRows(run(1)), wholeRows(run(2))];
    expect(wholePeople(run(1), result(...run(2)))).toEqual(both);
    expect(wholePeople(run(1), result(...run(2)), result(...run(2)))).toEqual(both);
    expect(wholePeople(result(...run(1)), run(2), result(...run(1)))).toEqual(both);
    // 청·적·녹을 일부만 읽었어도 같다
    const part = (stars: 1 | 2) => run(stars).filter((_, i) => i !== 2);
    expect(wholePeople(part(1), result(...part(2)))).toEqual([part(1), part(2)].map(wholeRows));
  });

  it('같은 스크롤에서 아래에 나온 사람은 청·적이 같아도 본인이 아니다(D504)', () => {
    // 녹인자를 못 읽은 부모
    const alike: Row[] = [OWN[0]!, OWN[1]!, ...OTHER];
    expect(wholePeople(result(...OWN), [...OWN, ...alike])).toEqual([wholeRows(OWN)]);
    expect(wholePeople([...OWN, ...alike])).toEqual([wholeRows(OWN)]);
    expect(
      wholePeople(result(...OWN), [
        ...OWN.map((r, i) => at(r, Math.floor(i / 2))),
        ...alike.map((r, i) => at(r, 3.7 + Math.floor(i / 2))),
      ]),
    ).toEqual([wholeRows(OWN)]);
  });

  it('본인의 아래에 나온 부모는 다시 봐도 본인이 되지 않는다(D504)', () => {
    const alike: Row[] = [OWN[0]!, OWN[1]!, ...OTHER];
    expect(wholePeople(result(...OWN), [...OWN, ...alike], result(...OWN))).toEqual([
      wholeRows(OWN),
    ]);
  });

  it('상세를 먼저 봤으면 가장 많이 겹치는 사람이 본인이다(D504)', () => {
    const alike: Row[] = [OWN[0]!, OWN[1]!, OWN[4]!, OTHER[0]!];
    const own = [wholeRows(OWN)];
    expect(wholePeople([...OWN, ...alike], result(...OWN))).toEqual(own);
    expect(wholePeople([...OWN, ...alike], result(...OWN), result(...OWN))).toEqual(own);
  });

  it('새 스크롤에 부모만 나오면 더 많이 겹치는 부모에게 붙인다(D504)', () => {
    const alike: Row[] = [OWN[0]!, OWN[1]!, ...OTHER];
    expect(wholePeople(result(...OWN), [...OWN, ...alike], alike)).toEqual([wholeRows(OWN)]);
  });

  it('새 스크롤에 나온 부모가 본인과 흰 인자를 함께 가져도 같다(D504)', () => {
    const closer: Row[] = [OWN[0]!, OWN[1]!, OWN[4]!, OTHER[0]!];
    const parts = [result(...OWN), [...OWN, ...closer], closer];
    expect(wholePeople(...parts)).toEqual([wholeRows(OWN)]);
    expect(wholePeople(...parts, result(...OWN))).toEqual([wholeRows(OWN)]);
  });

  it.each([4, 5])(
    '이미 본 부모가 새 스크롤에서 흰 인자 %i개를 더 보여도 본인에게 섞지 않는다(D504)',
    (n) => {
      const closer: Row[] = [OWN[0]!, OWN[1]!, OWN[4]!, OTHER[0]!];
      const more = ['가', '나', '다', '라', '마'].slice(0, n).map((w): Row => [w, 1]);
      const parts = [result(...OWN), [...OWN, ...closer], [...closer, ...more]];
      expect(group(...parts).dropped).toBe(0);
      expect(wholePeople(...parts)).toEqual([wholeRows(OWN)]);
      expect(wholePeople(...parts, result(...OWN))).toEqual([wholeRows(OWN)]);
      // 본인이 함께 나와도 같다
      expect(wholePeople(...parts, [...OWN, ...closer, ...more])).toEqual([wholeRows(OWN)]);
    },
  );

  it('이미 본 부모와 더 많이 겹치면 그 부모로 볼 수 없어도 본인에게 붙이지 않는다(D504)', () => {
    const shown = (...whites: string[]): Row[] => [
      OWN[0]!,
      OWN[1]!,
      OWN[4]!,
      ...whites.map((w): Row => [w, 1]),
    ];
    const parent = shown('가', '나', '다', '라', '마');
    const other = shown('가', '바', '사', '아', '자', '차');
    const parts = [result(...OWN), [...OWN, ...parent], other];
    const both = [OWN, other].map(wholeRows);
    expect(wholePeople(...parts)).toEqual(both);
    // 인자획득으로 돌아와도 같다
    expect(wholePeople(...parts, result(...OWN))).toEqual(both);
    expect(wholePeople(...parts, result(...OWN), other, result(...OWN))).toEqual(both);
  });

  it('겹치는 수가 같은 회차가 둘이면 나중 회차에 붙인다(D504)', () => {
    const [first, later] = [seenAt([3, '가', 1], [4, '나', 1]), seenAt([3, '가', 1], [4, '다', 1])];
    expect(wholePeople(first, later, [...HEADS, ['가', 1], ['라', 1]])).toEqual([
      wholeRows([...HEADS, ['가', 1], ['나', 1]]),
      wholeRows([...HEADS, ['가', 1], ['다', 1], ['라', 1]]),
    ]);
  });

  it('처음 보는 부모도 흰 인자가 겹치지 않으면 본인에게 붙이지 않는다(D504)', () => {
    const alike: Row[] = [OWN[0]!, OWN[1]!, ...OTHER];
    expect(wholePeople(result(...OWN), alike)).toEqual([OWN, alike].map(wholeRows));
    expect(wholePeople(OWN, alike)).toEqual([OWN, alike].map(wholeRows));
  });

  it('별이 다른 흰 인자만 이어지면 앞 회차에 남기지 않는다(D504)', () => {
    const before: Row[] = [...HEADS, ['가', 1], ['나', 1]];
    const whites: Row[] = [
      ['가', 2],
      ['나', 1],
      ['다', 1],
    ];
    const after = [...HEADS, ...whites];
    expect(group(result(...before), result(...whites))).toMatchObject({ dropped: 3 });
    expect(wholePeople(result(...before), result(...whites))).toEqual([wholeRows(before)]);
    expect(wholePeople(result(...before), result(...whites), result(...after))).toEqual(
      [before, after].map(wholeRows),
    );
  });

  it('청·적·녹의 이름을 못 읽은 회차는 권하지 않는다(D504)', () => {
    const unread: Row = [null, 3, 'blue'];
    expect(wholePeople(result(unread, ...WHITES))).toEqual([]);
    // 이름을 읽으면 권한다
    expect(wholePeople(result(unread, ...WHITES), result(...OWN))).toEqual([wholeRows(OWN)]);
    // 청·적·녹 없이 이어진 상세의 줄도 그 회차에 붙이지 않는다
    const after = group(result(unread, ...WHITES), [PARENT[3]!, ...PARENT], result(...OWN));
    expect(after.people.map(whole)).toEqual([wholeRows(OWN)]);
    expect(after.dropped).toBe(1);
  });

  it('같은 스크롤에서 늦게 읽힌 줄도 높이대로 나눈다(D504)', () => {
    const [blue, red, green, white] = [OWN[0]!, OWN[1]!, OWN[2]!, OWN[3]!];
    const [pBlue, pRed, pGreen, pWhite] = [
      PARENT[0]!,
      PARENT[1]!,
      PARENT[2]!,
      ['집중력', 2] as Row,
    ];
    // 부모의 흰 줄이 부모의 첫 줄보다 먼저 읽혔다
    expect(
      read([at(blue, 0), at(red, 0), at(green, 1), at(pWhite, 6), at(pBlue, 5), at(pRed, 5.01)])
        .people,
    ).toEqual([names([blue, red, green])]);
    // 본인의 흰 줄이 부모의 적인자와 청인자 사이에 읽혔다
    expect(
      read([at(blue, 0), at(pRed, 5), at(white, 1), at(pBlue, 5.01), at(pGreen, 6)]).people,
    ).toEqual([names([blue, white])]);
    // 본인의 적인자와 부모의 청인자를 둘 다 못 읽었다
    expect(
      read([at(blue, 0), at(green, 1), at(white, 1), at(pRed, 5), at(pGreen, 6), at(pWhite, 6)])
        .people,
    ).toEqual([names([blue, green, white])]);
    // 올려 읽어도 맨 위가 본인이다
    expect(
      read([at(pBlue, 5), at(pRed, 5), at(white, 1), at(green, 1.01), at(red, 0), at(blue, 0.01)])
        .people,
    ).toEqual([names([blue, red, green, white])]);
  });

  it('본인의 적인자만 읽힌 뒤에 나온 부모의 청인자를 섞지 않는다(D504)', () => {
    const parent = (top: number) => PARENT.map((r, i) => at(r, top + Math.floor(i / 2)));
    expect(read([at(OWN[1]!, 0), ...parent(5)]).people).toEqual([['마일']]);
    // 부모의 적인자가 먼저 읽혀도 그 줄에서 나눈다
    const [blue, red, ...rest] = parent(5);
    expect(read([at(OWN[0]!, 0), at(OWN[3]!, 1), red!, blue!, ...rest]).people).toEqual([
      ['스태미나', '오사카배'],
    ]);
    // 줄 높이를 모르면 같은 줄로 보지 않는다
    expect(read([OWN[1]!, ...PARENT]).people).toEqual([['마일']]);
  });

  it('인식 사건의 본인 표시가 기록과 상태까지 간다(D504)', () => {
    const event = {
      type: 'factor' as const,
      at: 1,
      key: 'result:s1:0',
      name: '지능',
      stars: 1 as const,
      color: 'blue' as const,
      votes: { name: 1, stars: 1, total: 1 },
      conflict: false,
      raw: [],
    };
    const factorsOf = (e: Parameters<typeof entryFromRecognition>[0]) => {
      const { key, body } = entryFromRecognition(e)!;
      return replay([{ key, at: 1, seq: 1, ...body } as TrainingEntry]).factors;
    };
    const owner = { id: 'result', role: 'self', cardId: null, row: 0, column: 0 } as const;
    expect(factorsOf({ ...event, owner, line: 1.5 })[0]).toMatchObject({
      name: '지능',
      own: true,
      line: 1.5,
    });
    expect(factorsOf(event)[0]).not.toHaveProperty('own');
    expect(factorsOf(event)[0]).not.toHaveProperty('line');
  });

  it('청인자를 못 알아봐도 적인자가 또 나오면 나눈다', () => {
    expect(read([...OWN, ...PARENT.slice(1)]).people).toEqual([names(OWN)]);
  });
});
