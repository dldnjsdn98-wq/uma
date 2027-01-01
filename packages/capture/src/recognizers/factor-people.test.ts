import { describe, expect, it } from 'vitest';
import {
  resolvePeople,
  type FactorSegment,
  type PersonStart,
  type SeenCard,
} from './factor-people.ts';

/** 본인 10줄, 부모 6줄 */
const NAMES = (p: string, rows: number) =>
  Array.from({ length: rows }, (_, r) => [`${p}왼쪽 인자 ${r}가`, `${p}오른쪽 인자 ${r}나`]);
const SELF = NAMES('본인', 10);
const PARENT = NAMES('부모', 6);
const PITCH = 50;
const ALL = [...SELF, ...PARENT];

/** 전체 목록의 from~to줄을 본 구간. 첫 줄이 구간의 y 0이다 */
function seen(id: number, from: number, to: number, o: Partial<FactorSegment> = {}): FactorSegment {
  const starts: PersonStart[] = [];
  if (from === 0) starts.push({ id: 0, y: 0, self: true, cardId: null });
  if (from <= 10 && to > 10)
    starts.push({ id: 1, y: (10 - from) * PITCH, self: false, cardId: '110001' });
  return {
    id,
    owner: '111601',
    portrait: 1,
    pitch: PITCH,
    starts,
    cards: ALL.slice(from, to).flatMap((names, r) =>
      names.map((name, column) => ({
        key: `s${id}:${from + r}:${column}`,
        y: r * PITCH + 1,
        column: column as 0 | 1,
        name,
        stars: ((from + r + column) % 3) + 1,
      })),
    ),
    ...o,
  };
}
/** 'role줄' 목록. 한 사람이면 한 id여야 한다 */
const summary = (segments: FactorSegment[]) => {
  const people = new Map<string, { role: string; cardId: string | null; rows: Set<number> }>();
  for (const { person, row } of resolvePeople(segments).values()) {
    const p = people.get(person.id) ?? { ...person, rows: new Set<number>() };
    p.rows.add(row);
    people.set(person.id, p);
  }
  return [...people.values()].map((p) => [p.role, p.cardId, p.rows.size]);
};

describe('인자 상세의 줄을 사람마다 나누기', () => {
  it('한 번에 이어 본 목록은 첫 줄로 나눈다', () => {
    expect(summary([seen(1, 0, 16)])).toEqual([
      ['self', '111601', 10],
      ['ancestor', '110001', 6],
    ]);
  });

  it('스크롤이 끊겨도 겹친 줄이 있으면 잇는다. 본 순서와 상관없다', () => {
    const want = [
      ['self', '111601', 10],
      ['ancestor', '110001', 6],
    ];
    const [a, b, c] = [seen(1, 0, 5), seen(2, 4, 8), seen(3, 6, 16)];
    expect(summary([a, b, c])).toEqual(want);
    expect(new Map(summary([c, b, a]).map((x) => [x[0], x]))).toEqual(
      new Map(want.map((x) => [x[0], x])),
    );
  });

  it('이어지는지 모르는 줄은 모름으로 두고, 그 아래 부모는 가른다', () => {
    expect(summary([seen(1, 0, 4), seen(2, 6, 16)])).toEqual([
      ['self', '111601', 4],
      ['ancestor', '110001', 6],
      ['unknown', '111601', 4],
    ]);
  });

  it('다른 개체를 열면 본인을 따로 센다. 카드가 같아도 줄이 다르면 다른 개체다', () => {
    const other = (o: Partial<FactorSegment>) => ({
      ...seen(2, 0, 5),
      cards: seen(2, 0, 5).cards.map((c) => ({ ...c, name: `다른 ${c.key} 이름` })),
      ...o,
    });
    expect(summary([seen(1, 0, 5), other({})])).toHaveLength(2);
    // 카드가 다르면 줄을 읽기 전에도 다른 개체다
    const blank = seen(2, 0, 5).cards.map((c) => ({ ...c, name: null }));
    expect(summary([seen(1, 0, 5), other({ owner: '110501', cards: blank })])).toHaveLength(2);
    // 같은 개체를 다시 열면 하나다
    expect(summary([seen(1, 0, 5), seen(2, 0, 8)])).toEqual([['self', '111601', 8]]);
  });

  it('글자 몇 개와 별 하나를 다르게 읽어도 잇는다', () => {
    const b = seen(2, 3, 8);
    const [first, ...rest] = b.cards;
    const cards = [{ ...first!, name: '본인윈쪽 인자 3가', stars: 9 }, ...rest];
    expect(summary([seen(1, 0, 6), { ...b, cards }])).toEqual([['self', '111601', 8]]);
  });

  it('겹친 칸이 적어도 두 칸 넘게 뚜렷이 어긋나면 본인끼리 합치지 않는다(D429)', () => {
    /** 겹치는 칸이 n개뿐인, 초상을 모르는 다른 구간. change로 그 칸들을 바꾼다 */
    const few = (n: number, change: (c: SeenCard, i: number) => Partial<SeenCard>) => {
      const s = seen(2, 0, 5, { owner: null });
      return {
        ...s,
        cards: s.cards.map((c, i) => (i < n ? { ...c, ...change(c, i) } : { ...c, name: null })),
      };
    };
    const count = (s: FactorSegment) => summary([seen(1, 0, 5), s]).length;
    const other = (_: SeenCard, i: number) => ({ name: `전혀 딴판 ${'가나다'[i]}` });
    expect(count(few(2, other))).toBe(2);
    expect(count(few(3, (c, i) => (i ? other(c, i) : {})))).toBe(2);
    const stars = (c: SeenCard) => ({ stars: (c.stars! % 3) + 1 });
    expect(count(few(3, stars))).toBe(2);
    // 한 칸의 이름이나 별을 잘못 읽은 것으로는 갈라지지 않는다
    expect(count(few(1, other))).toBe(1);
    expect(count(few(2, (c, i) => (i ? {} : other(c, i))))).toBe(1);
    expect(count(few(2, (c, i) => (i ? {} : stars(c))))).toBe(1);
    expect(
      count(few(3, (c, i) => (i ? {} : { name: c.name!.replace('본', '분'), ...stars(c) }))),
    ).toBe(1);
    // 겹친 칸이 없으면 전처럼 같은 사람으로 본다
    expect(count(few(0, other))).toBe(1);
  });

  it('위쪽의 첫 줄을 나중에 찾아도 앞에서 정한 사람의 id가 바뀌지 않는다', () => {
    const all = seen(1, 0, 16);
    const parent = { ...all, starts: all.starts.filter((s) => !s.self) };
    const idOf = (s: FactorSegment) => resolvePeople([s]).get('s1:12:0')!.person.id;
    expect(idOf(parent)).toBe(idOf(all));
  });

  it('모르는 줄은 그때 열려 있던 본인을 안다. 초상이 다르면 그 본인이 아니다', () => {
    const lost = seen(3, 6, 9);
    const selfOf = (segments: FactorSegment[]) =>
      resolvePeople(segments).get('s3:7:0')!.person.self;
    const b = { ...seen(4, 0, 3), owner: '110501' };
    expect(selfOf([seen(1, 0, 4), lost, b])).toBe('1.0');
    expect(selfOf([b, { ...lost, owner: '100101' }])).toBeUndefined();
  });

  it('초상을 못 본 구간은 앞 본인에게 붙이지 않는다. 겹친 줄로만 잇는다(D492)', () => {
    const hidden = { owner: null, portrait: null };
    const lost = resolvePeople([seen(1, 0, 4), seen(3, 6, 9, hidden)]).get('s3:7:0')!.person;
    expect(lost).toMatchObject({ role: 'unknown', cardId: null });
    expect(lost.self).toBeUndefined();
    // 초상이 다시 보이면 그때 붙인다. 다른 초상이면 누구인지 몰라도 앞 본인이 아니다
    const later = (portrait: number) =>
      resolvePeople([seen(1, 0, 4), seen(3, 6, 9, { owner: null, portrait })]).get('s3:7:0')!
        .person;
    expect(later(1).self).toBe('1.0');
    expect(later(2).self).toBeUndefined();
    // 초록 띠가 보여도, 이름을 못 읽었으면 앞 본인으로 보지 않는다
    const s = seen(2, 0, 5, hidden);
    const blank = { ...s, cards: s.cards.map((c) => ({ ...c, name: null })) };
    expect(summary([seen(1, 0, 5), blank])).toHaveLength(2);
    expect(summary([blank, { ...seen(4, 0, 5), id: 4 }])).toHaveLength(2);
    expect(summary([seen(1, 0, 5), s])).toEqual([['self', '111601', 5]]);
    expect(summary([seen(1, 0, 6), seen(2, 3, 8, hidden)])).toEqual([['self', '111601', 8]]);
  });

  it('위쪽 초상을 뒤에 알아보면 본인의 카드로 적는다', () => {
    expect(summary([seen(1, 0, 5, { owner: null }), seen(2, 3, 8)])).toEqual([
      ['self', '111601', 8],
    ]);
  });

  it('비슷해 보이는 카드(guess)는 이름으로만 쓰고, 사람을 잇거나 가르는 데 쓰지 않는다(D494)', () => {
    const guess = (id: number, portrait: number | null, o: Partial<FactorSegment> = {}) =>
      seen(id, 0, 5, { owner: null, guess: '104101', portrait, ...o });
    expect(summary([guess(1, 1)])).toEqual([['self', '104101', 5]]);
    // 이름을 못 읽은 다른 초상: 같은 카드로 보여도 한 사람으로 합치지 않는다
    const blank = seen(2, 0, 5).cards.map((c) => ({ ...c, name: null }));
    expect(summary([guess(1, 1), guess(2, 2, { cards: blank })])).toHaveLength(2);
    // 뚜렷이 알아본 카드가 있으면 그것이 먼저다
    expect(summary([guess(1, 1), seen(2, 3, 8)])).toEqual([['self', '111601', 8]]);
    expect(summary([seen(3, 6, 9, { owner: null, guess: '104101' })])).toEqual([
      ['unknown', '104101', 3],
    ]);
  });

  describe('이름은 가리고 별만 보인 줄(D494)', () => {
    /** 8~13줄을 가린 채 본 구간. 부모의 첫 줄 위에 있는 본인의 줄은 이름이 가렸다 */
    const hidden = (change: (c: SeenCard) => Partial<SeenCard> = () => ({})): FactorSegment => {
      const s = seen(2, 8, 14, { owner: null, portrait: null });
      return {
        ...s,
        cards: s.cards.map((c) => (c.y < 2 * PITCH ? { ...c, name: null, ...change(c) } : c)),
      };
    };

    it('바로 아래 부모의 목록이 이어지면, 앞에서 본 같은 자리의 줄로 본다', () => {
      expect(summary([seen(1, 0, 16), hidden()])).toEqual([
        ['self', '111601', 10],
        ['ancestor', '110001', 6],
      ]);
      const got = resolvePeople([seen(1, 0, 16), hidden()]).get('s2:8:1')!;
      expect(got).toMatchObject({ row: 8, column: 1, person: { id: '1.0' } });
    });

    it('별이 다르거나, 이름이 하나라도 읽혔거나, 앞에서 못 본 줄이면 모름이다', () => {
      const unknown = (segments: FactorSegment[]) =>
        summary(segments).filter(([role]) => role === 'unknown');
      const all = seen(1, 0, 16);
      expect(unknown([all, hidden((c) => ({ stars: (c.stars! % 3) + 1 }))])).toHaveLength(1);
      // 부모가 같은 다른 사람의 줄일 수 있다
      expect(
        unknown([all, hidden((c) => (c.column ? {} : { name: '딴 사람의 인자' }))]),
      ).toHaveLength(1);
      const gap = { ...all, cards: all.cards.filter((c) => c.key !== 's1:9:1') };
      expect(unknown([gap, hidden()])).toHaveLength(1);
      // 부모의 목록이 이어지지 않으면 그 위도 모른다
      const other = hidden();
      const cards = other.cards.map((c) => ({ ...c, name: c.name && `딴판 ${c.key}` }));
      expect(unknown([all, { ...other, cards }])).toHaveLength(1);
    });
  });
});
