/** 얼굴 익히기와 덱의 근거(T29 조각 D). 서명은 인물의 번호이고, 차이가 작으면 같은 얼굴이다 */
import { describe, expect, it } from 'vitest';
import { deckFit, guessDeck, type DeckCandidate, type DeckEvidence } from './deck-evidence.ts';
import {
  learnFaces,
  withRunFaces,
  type FaceBook,
  type KnownFace,
  type RunFace,
} from './face-book.ts';
import { withFaces, type MenuFaceRead, type SupportType } from './menu-faces.ts';
import type { StatName } from './text.ts';

/** 카드 id는 `유형-인물`이고, 같은 인물의 다른 버전은 `유형-인물-버전`이다 */
const typeOf = (id: string) => id.split('-')[0] as SupportType;
const personOf = (id: string) => id.split('-')[1] ?? null;
/** 0.5까지는 같고 0.7부터는 다르다. 그 사이와 `!`(판이 다름)는 모른다 */
const same = (a: string, b: string) => {
  const d = Math.abs(Number(a) - Number(b));
  return d < 0.5 ? true : d < 0.7 || Number.isNaN(d) ? null : false;
};
const bookOf = (known: readonly KnownFace[] = []): FaceBook => ({ known, same, personOf });

type Seen = Pick<DeckEvidence, 'menus' | 'faces'>;
const look = (seen: Seen, turn: number, read: MenuFaceRead): Seen => ({
  menus: withFaces(seen.menus, turn, read),
  faces: withRunFaces(seen.faces ?? [], turn, read, same),
});
/** 턴마다 한 훈련에서 본 얼굴 `유형-인물`(서명은 인물의 번호). 서명을 따로 주면 `유형-인물=서명` */
const menus = (...turns: string[][]): Seen =>
  turns.reduce<Seen>(
    (seen, list, k) =>
      look(seen, 40 + k, {
        key: `m${k}:speed`,
        selected: 'speed',
        partners: list.map((x) => {
          const [id, face = personOf(id!)!] = x.split('=');
          return { type: typeOf(id!), ...(face !== '?' && { face }) };
        }),
      }),
    { menus: [], faces: [] },
  );
/** 두 턴 모두에서 본 얼굴들 */
const twice = (...list: string[]) => menus(list, list);
const DECK = ['speed-1', 'speed-2', 'stamina-3', 'stamina-4', 'wit-5', 'group-6'];
const swap = (a: string, b: string | null) => DECK.map((c) => (c === a ? b : c));
const learn = (m: Seen, deck: (string | null)[] = DECK, known: KnownFace[] = []) =>
  learnFaces(bookOf(known), m.faces!, deck, typeOf);
/** 익힌 것을 `인물의 번호: 후보`로 */
const read = (known: readonly KnownFace[]) =>
  Object.fromEntries(known.map((x) => [x.face, x.people]));

describe('익히기', () => {
  it('그 덱에서 그 유형인 카드의 인물 가운데 하나로 적는다. 한 장뿐이면 정해진다', () => {
    expect(read(learn(twice('speed-1', 'wit-5')))).toEqual({ 1: ['1', '2'], 5: ['5'] });
  });
  it('서로 다른 두 턴에서 본 얼굴만 익힌다. 유형이 없거나 서명을 못 읽은 얼굴은 넣지 않는다', () => {
    expect(learn(menus(['speed-1'], ['wit-5']))).toEqual([]);
    const again = {
      key: 'n1:speed',
      selected: 'speed',
      partners: [{ type: 'speed', face: '1' }],
    } as const;
    expect(learn(look(menus(['speed-1']), 40, again))).toEqual([]);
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
    expect(learnFaces(bookOf(known), twice('speed-1', 'speed-2').faces!, DECK, typeOf)).toBe(known);
  });
  it('남는 인물이 없으면 그 얼굴은 버리고, 다음에 다시 익힌다', () => {
    const wrong = [{ face: '5', people: ['9'] }];
    const dropped = learn(twice('wit-5'), DECK, wrong);
    expect(dropped).toEqual([]);
    expect(read(learn(twice('wit-5'), DECK, [...dropped]))).toEqual({ 5: ['5'] });
  });
  it('같은 얼굴인지 모르면 익히지도, 처음 보는 얼굴로 치지도 않는다', () => {
    const known = [{ face: '5', people: ['5'] }];
    const far = twice('wit-5=5.6');
    expect(learnFaces(bookOf(known), far.faces!, DECK, typeOf)).toBe(known);
    const at = (seen: Seen) => deckFit(deck('a'), evidence(seen), typeOf, bookOf(known));
    expect(at(twice('wit-5=5.2'))).toMatchObject({ confirmed: ['wit-5'], newFace: false });
    expect(at(far)).toMatchObject({ confirmed: [], newFace: false });
    expect(at(twice('wit-9'))).toMatchObject({ confirmed: [], newFace: true });
  });
  it('판이 달라 견줄 수 없는 옛 얼굴은 버리고 새로 익힌다', () => {
    const old = [{ face: '!', people: ['5'] }];
    expect(read(learn(twice('wit-5'), DECK, old))).toEqual({ 5: ['5'] });
    // 근거로 쓸 때도 옛 얼굴이 새 얼굴을 막지 않는다
    const mixed = bookOf([...old, ...BOOK.known]);
    expect(deckFit(deck('a'), evidence(ALL), typeOf, mixed).confirmed).toEqual(DECK);
    // 이 육성에서 모은 것도 같다: 육성 중에 앱을 올렸을 때
    const run = [
      { face: '!', seen: [{ turn: 1, visit: 'v', stat: 'speed', type: 'wit' }] },
    ] as const;
    const now = { key: 'm9:wit', selected: 'wit', partners: [{ type: 'wit', face: '5' }] } as const;
    expect(withRunFaces(run, 40, now, same).map((x) => x.face)).toEqual(['5']);
  });
  it('자리가 어긋나 다른 얼굴로 나온 것은, 함께 본 적이 없어 다른 인물로 익히지 않는다', () => {
    const list = [['speed-1'], ['speed-1=7.9'], ['speed-1'], ['speed-1=7.9'], ['speed-1']];
    expect(read(learn(menus(...list)))).toEqual({ 1: ['1', '2'] });
    // 정말 둘이면 한 메뉴에서 함께 나온다
    expect(read(learn(menus(...list, ['speed-1', 'speed-2'], ['speed-2'])))).toEqual({
      1: ['1', '2'],
      2: ['1', '2'],
    });
  });
  it('덱에 모르는 칸이 있거나, 그 유형의 카드보다 얼굴이 많으면 익히지 않는다', () => {
    expect(learn(twice('wit-5'), swap('speed-2', null))).toEqual([]);
    expect(read(learn(twice('wit-5', 'wit-9', 'speed-1')))).toEqual({ 1: ['1', '2'] });
  });
});

const deck = (id: string, supports: (string | null)[] = DECK): DeckCandidate => ({ id, supports });
const evidence = (seen: Seen, events: string[] = []): DeckEvidence => ({
  ...seen,
  scenario: null,
  events: events.map((x) => {
    const [id, step] = x.split(':');
    return { kind: 'support', id: id!, eventId: x, step: Number(step) };
  }),
});
const ALL = twice(...DECK);
/** DECK으로 한 번 키워 익힌 것 */
const BOOK = bookOf(learn(ALL));
const fit = (supports: (string | null)[], m: Seen, events: string[] = [], book = BOOK) =>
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
    const at = (m: Seen) => guessDeck([deck('a')], evidence(m), typeOf, BOOK).kind;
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
      { face: '1', people: ['1'] },
      { face: '2', people: ['1'] },
    ]);
    expect(fit(DECK, ALL, [], broken)).toMatchObject({
      confirmed: [],
      against: null,
      newFace: false,
    });
  });
  it('서명이 없는 근거는 익힌 얼굴이 있어도 전과 같다', () => {
    const { faces: _, ...old } = ALL;
    const events = ['speed-1:1', 'stamina-3:1', 'wit-5:1'];
    for (const supports of [DECK, swap('speed-2', 'power-9')])
      expect(deckFit(deck('a', supports), evidence(old, events), typeOf, BOOK)).toEqual(
        deckFit(deck('a', supports), evidence(old, events), typeOf),
      );
  });
});

describe('자리가 어긋나 같은 인물이 다른 얼굴로 나옴', () => {
  it('익힌 얼굴과 함께 본 적이 없으면 처음 보는 얼굴로 치지 않는다', () => {
    const odd = menus(
      ['speed-1', 'speed-2'],
      ['speed-1=8', 'speed-2'],
      ['speed-1', 'speed-2'],
      ['speed-1=8'],
    );
    expect(fit(DECK, odd)).toMatchObject({ against: null, newFace: false });
    // 9는 1과도 2와도 한 메뉴에서 봤다
    const real = twice('speed-1', 'speed-2', 'speed-9');
    expect(fit(DECK, real).newFace).toBe(true);
  });
  it('한 번 다르게 나온 것은 아무것도 바꾸지 않는다', () => {
    const once = look(ALL, 50, {
      key: 'z:speed',
      selected: 'speed',
      partners: [{ type: 'wit', face: '77' }],
    });
    expect(guessDeck([deck('a')], evidence(once), typeOf, BOOK).kind).toBe('sure');
    expect(fit(DECK, once).newFace).toBe(false);
  });
});

describe('얼굴 모으기', () => {
  const read = (
    key: string,
    selected: StatName,
    ...faces: (string | undefined)[]
  ): MenuFaceRead => ({
    key: `${key}:${selected}`,
    selected,
    partners: faces.map((face) => ({ type: 'speed', ...(face && { face }) })),
  });
  const add = (list: readonly RunFace[], turn: number, r: MenuFaceRead) =>
    withRunFaces(list, turn, r, same);
  it('서명은 처음 것만 두고 본 자리를 더한다. 같은 사건이 서명을 달고 다시 와도 한 번이다', () => {
    let list: readonly RunFace[] = [];
    expect(add(list, 40, read('m1', 'speed', undefined))).toBe(list);
    list = add(list, 40, read('m1', 'speed', '1'));
    expect(add(list, 40, read('m1', 'speed', '1.1'))).toBe(list);
    list = add(list, 41, read('m2', 'wit', '1.1', '2'));
    expect(list.map((x) => [x.face, x.seen.map((s) => `${s.visit}:${s.stat}`)])).toEqual([
      ['1', ['m1:speed', 'm2:wit']],
      ['2', ['m2:wit']],
    ]);
    expect(add(list, 0, read('m3', 'wit', '3'))).toBe(list);
  });
  it('같은 메뉴에서 같은 훈련을 다르게 다시 읽으면 나중 것이다', () => {
    const list = add(add([], 40, read('m1', 'speed', '1')), 40, read('m1', 'speed', '5'));
    expect(list.map((x) => x.face)).toEqual(['5']);
  });
  it('끝없이 쌓이지 않는다: 한 번만 본 오래된 것부터 버린다', () => {
    let list: readonly RunFace[] = [];
    for (let k = 0; k < 40; k++) list = add(list, k + 1, read(`m${k}`, 'speed', '1', `${k + 10}`));
    expect(list).toHaveLength(16);
    expect(list[0]).toMatchObject({ face: '1' });
    expect(list[0]!.seen).toHaveLength(40);
    expect(list.at(-1)!.face).toBe('49');
  });
});
