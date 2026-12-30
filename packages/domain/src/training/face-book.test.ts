/** 얼굴 익히기와 덱의 근거(T29 조각 D). 서명은 인물의 번호이고, 차이가 작으면 같은 얼굴이다 */
import { describe, expect, it } from 'vitest';
import { deckFit, guessDeck, type DeckCandidate, type DeckEvidence } from './deck-evidence.ts';
import { learnFaces, type FaceBook, type KnownFace } from './face-book.ts';
import { withFaces, type FaceSign, type MenuFaces, type SupportType } from './menu-faces.ts';
import type { StatName } from './text.ts';

/** 카드 id는 `유형-인물`이고, 같은 인물의 다른 버전은 `유형-인물-버전`이다 */
const typeOf = (id: string) => id.split('-')[0] as SupportType;
const personOf = (id: string) => id.split('-')[1] ?? null;
/** 0.5까지는 같고 0.7부터는 다르다. 그 사이는 모른다 */
const same = (a: FaceSign, b: FaceSign) => {
  const d = Math.abs(a[0]! - b[0]!);
  return d < 0.5 ? true : d < 0.7 ? null : false;
};
const bookOf = (known: readonly KnownFace[] = []): FaceBook => ({ known, same, personOf });

/** 턴마다 본 얼굴 `유형-인물`. 같은 인물도 읽을 때마다 조금 다르다 */
const menus = (...turns: string[][]): MenuFaces[] =>
  turns.map((list, k) => ({
    turn: 40 + k,
    visit: `m${k}`,
    faces: { speed: list.map(typeOf) },
    signs: {
      speed: list.map((x) => (personOf(x) === '?' ? null : [Number(personOf(x)) + k / 100])),
    },
  }));
/** 두 턴 모두에서 본 얼굴들 */
const twice = (...list: string[]) => menus(list, list);
const DECK = ['speed-1', 'speed-2', 'stamina-3', 'stamina-4', 'wit-5', 'group-6'];
const swap = (a: string, b: string | null) => DECK.map((c) => (c === a ? b : c));
const learn = (m: MenuFaces[], deck: (string | null)[] = DECK, known: KnownFace[] = []) =>
  learnFaces(bookOf(known), m, deck, typeOf);
/** 익힌 것을 `인물의 번호: 후보`로 */
const read = (known: readonly KnownFace[]) =>
  Object.fromEntries(known.map((x) => [Math.floor(x.face[0]!), x.people]));

describe('익히기', () => {
  it('그 덱에서 그 유형인 카드의 인물 가운데 하나로 적는다. 한 장뿐이면 정해진다', () => {
    expect(read(learn(twice('speed-1', 'wit-5')))).toEqual({ 1: ['1', '2'], 5: ['5'] });
  });
  it('서로 다른 두 턴에서 본 얼굴만 익힌다. 유형이 없거나 서명을 못 읽은 얼굴은 넣지 않는다', () => {
    expect(learn(menus(['speed-1'], ['wit-5']))).toEqual([]);
    const once = menus(['speed-1']);
    expect(learn([...once, ...once.map((m) => ({ ...m, visit: 'again' }))])).toEqual([]);
    expect(learn(twice('none-9', 'speed-?'))).toEqual([]);
  });
  it('다른 덱에서 또 보면 겹치는 인물만 남고, 남은 얼굴도 하나씩 지워진다', () => {
    const first = [...learn(twice('speed-1', 'speed-2'))];
    expect(read(first)).toEqual({ 1: ['1', '2'], 2: ['1', '2'] });
    const other = ['speed-1', 'speed-7', 'stamina-3', 'stamina-4', 'wit-5', 'group-6'];
    // 7은 처음 보는 얼굴이지만 1이 정해져 하나만 남는다
    expect(read(learn(twice('speed-1', 'speed-7'), other, first))).toEqual({
      1: ['1'],
      2: ['1', '2'],
      7: ['7'],
    });
  });
  it('인물마다 얼굴이 하나라, 다른 유형의 카드로 만나도 좁혀진다', () => {
    const first = [...learn(twice('speed-1', 'speed-2'))];
    const other = ['power-1', 'speed-8', 'stamina-3', 'stamina-4', 'wit-5', 'group-6'];
    expect(read(learn(twice('power-1'), other, first))[1]).toEqual(['1']);
  });
  it('같은 육성에서 다시 불러도 같고, 바뀐 것이 없으면 받은 것 그대로다', () => {
    const known = learn(twice('speed-1', 'speed-2', 'wit-5'));
    expect(learnFaces(bookOf(known), twice('speed-1', 'speed-2'), DECK, typeOf)).toBe(known);
  });
  it('남는 인물이 없으면 그 얼굴은 버리고, 다음에 다시 익힌다', () => {
    const wrong = [{ face: [5], people: ['9'] }];
    const dropped = learn(twice('wit-5'), DECK, wrong);
    expect(dropped).toEqual([]);
    expect(read(learn(twice('wit-5'), DECK, [...dropped]))).toEqual({ 5: ['5'] });
  });
  it('같은 얼굴인지 모르면 익히지도, 처음 보는 얼굴로 치지도 않는다', () => {
    const between = (face: number) =>
      twice('wit-5').map((m) => ({ ...m, signs: { speed: [[face]] } }));
    const known = [{ face: [5], people: ['5'] }];
    expect(learnFaces(bookOf(known), between(5.6), DECK, typeOf)).toBe(known);
    expect(read(learn(between(5.6)))).toEqual({ 5: ['5'] });
    const at = (face: number) => deckFit(deck('a'), evidence(between(face)), typeOf, bookOf(known));
    expect(at(5.2)).toMatchObject({ confirmed: ['wit-5'], newFace: false });
    expect(at(5.6)).toMatchObject({ confirmed: [], newFace: false });
    expect(at(9)).toMatchObject({ confirmed: [], newFace: true });
  });
  it('덱에 모르는 칸이 있거나, 그 유형의 카드보다 얼굴이 많으면 익히지 않는다', () => {
    expect(learn(twice('wit-5'), swap('speed-2', null))).toEqual([]);
    expect(read(learn(twice('wit-5', 'wit-9', 'speed-1')))).toEqual({ 1: ['1', '2'] });
  });
});

const deck = (id: string, supports: (string | null)[] = DECK): DeckCandidate => ({ id, supports });
const evidence = (m: MenuFaces[], events: string[] = []): DeckEvidence => ({
  menus: m,
  scenario: null,
  events: events.map((x) => {
    const [id, step] = x.split(':');
    return { kind: 'support', id: id!, eventId: x, step: Number(step) };
  }),
});
const ALL = twice(...DECK);
/** DECK으로 한 번 키워 익힌 것 */
const BOOK = bookOf(learn(ALL));
const fit = (supports: (string | null)[], m: MenuFaces[], events: string[] = [], book = BOOK) =>
  deckFit(deck('a', supports), evidence(m, events), typeOf, book);

describe('덱의 근거', () => {
  it('누구인지 하나로 못 정한 얼굴도, 둘을 다 봤으면 두 카드가 모두 덱에 있다', () => {
    expect(fit(DECK, twice('speed-1')).confirmed).toEqual([]);
    expect(fit(DECK, twice('speed-1', 'speed-2'))).toMatchObject({
      confirmed: ['speed-1', 'speed-2'],
      byFace: ['speed-1', 'speed-2'],
    });
  });
  it('여섯 장을 모두 보면 이벤트 없이도 정해진다. 다섯 장이면 아니다', () => {
    const at = (m: MenuFaces[]) => guessDeck([deck('a')], evidence(m), typeOf, BOOK).kind;
    expect(at(ALL)).toBe('sure');
    expect(at(twice(...DECK.slice(1)))).toBe('likely');
  });
  it('익히지 않은 얼굴은 어긋남이 아니지만, 그 덱의 카드일 수 없으면 저절로 넣지 않는다', () => {
    const now = twice(...swap('speed-2', 'speed-9').flatMap((x) => x ?? []));
    const events = ['speed-1:1', 'stamina-3:1', 'wit-5:1', 'group-6:1'];
    expect(fit(DECK, now)).toMatchObject({ against: null, newFace: true });
    expect(guessDeck([deck('a')], evidence(now, events), typeOf, BOOK).kind).toBe('likely');
    // 익힌 얼굴이 없으면 가리지 못한다
    expect(guessDeck([deck('a')], evidence(now, events), typeOf).kind).toBe('sure');
    // 얼굴을 아직 모르는 카드의 자리가 있으면 그 카드일 수 있다
    expect(fit(swap('speed-2', 'speed-8') as string[], now).newFace).toBe(false);
  });
  it('짝이 없는 얼굴 하나는 의심까지만이고, 둘이거나 그 인물의 이벤트를 함께 봤으면 뺀다', () => {
    const one = swap('wit-5', 'wit-9');
    expect(fit(one, ALL)).toMatchObject({ against: 'doubt' });
    expect(fit(one, ALL, ['wit-5:1'])).toMatchObject({ against: 'out' });
    // 다른 인물의 첫 이벤트는 덱 밖에서도 나온다
    expect(fit(one, ALL, ['wit-7:1'])).toMatchObject({ against: 'doubt' });
    const two = one.map((c) => (c === 'group-6' ? 'group-9' : c));
    expect(fit(two, ALL)).toMatchObject({ against: 'out' });
  });
  it('덱의 모르는 칸은 짝이 없는 얼굴의 자리가 된다', () => {
    expect(fit(swap('wit-5', null), ALL)).toMatchObject({ against: null, newFace: false });
  });
  it('같은 인물의 같은 유형인 다른 카드는 가리지 못한다. 두 덱이 함께 있으면 정하지 않는다', () => {
    const version = swap('wit-5', 'wit-5-b');
    expect(fit(version, ALL)).toMatchObject({ against: null, byFace: version });
    const list = [deck('a'), deck('b', version)];
    expect(guessDeck(list, evidence(ALL), typeOf, BOOK).kind).toBe('likely');
    expect(guessDeck(list, evidence(ALL, ['wit-5:1']), typeOf, BOOK)).toMatchObject({
      kind: 'sure',
      fits: [{ id: 'a' }, { id: 'b' }],
    });
    // 다른 버전의 이벤트를 봤으면 얼굴만으로 이 카드라고 하지 않는다
    expect(fit(version, ALL, ['wit-5:1']).unconfirmed).toEqual(['wit-5-b']);
  });
  it('익힌 것끼리 맞지 않으면 얼굴을 쓰지 않는다', () => {
    const broken = bookOf([
      { face: [1], people: ['1'] },
      { face: [2], people: ['1'] },
    ]);
    expect(fit(DECK, ALL, [], broken)).toMatchObject({
      confirmed: [],
      against: null,
      newFace: false,
    });
  });
  it('서명이 없는 근거는 익힌 얼굴이 있어도 전과 같다', () => {
    const old = ALL.map(({ signs: _, ...m }) => m);
    const events = ['speed-1:1', 'stamina-3:1', 'wit-5:1'];
    for (const supports of [DECK, swap('speed-2', 'power-9')])
      expect(deckFit(deck('a', supports), evidence(old, events), typeOf, BOOK)).toEqual(
        deckFit(deck('a', supports), evidence(old, events), typeOf),
      );
  });
});

it('얼굴의 서명도 메뉴마다 모은다. 다시 읽은 훈련의 옛 서명은 남지 않는다', () => {
  const partner = (type: SupportType, face?: FaceSign) => ({ type, ...(face && { face }) });
  const read = (selected: StatName, ...partners: ReturnType<typeof partner>[]) => ({
    key: `m1:${selected}`,
    selected,
    partners,
  });
  let m: readonly MenuFaces[] = [];
  m = withFaces(m, 40, read('speed', partner('speed', [1]), partner('wit')));
  expect(m[0]!.signs).toEqual({ speed: [[1], null] });
  m = withFaces(m, 40, read('guts', partner('guts')));
  expect(m[0]!.signs).toEqual({ speed: [[1], null] });
  m = withFaces(m, 40, read('speed', partner('speed')));
  expect(m[0]).not.toHaveProperty('signs');
});
