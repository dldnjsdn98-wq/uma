/** 진행 중인 육성의 덱 고르기(T29 조각 C). 얼굴의 유형은 태블릿 캡처(무인도 37~39턴)에서 읽힌 것이다 */
import { describe, expect, it } from 'vitest';
import type { TrainingPartner } from '@uma/schema/capture';
import type { TrainingEventTitle } from '@uma/schema/data';
import {
  buildOwnerLookup,
  deckFit,
  guessDeck,
  type DeckCandidate,
  type DeckEvidence,
  type SeenOwner,
} from './deck-evidence.ts';
import { withFaces, type MenuFaces, type SupportType } from './menu-faces.ts';
import type { StatName } from './text.ts';

/** id의 글자가 유형이다: `speed-1` */
const typeOf = (id: string) => (id === '?' ? null : (id.split('-')[0] as SupportType));
const DECK = ['speed-1', 'speed-2', 'stamina-1', 'stamina-2', 'wit-1', 'group-1'];
const deck = (id: string, supports: (string | null)[] = DECK, x: Partial<DeckCandidate> = {}) => ({
  id,
  supports,
  ...x,
});
/** DECK에서 a를 b로 바꾼 덱 */
const swap = (id: string, a: string, b: string | null) =>
  deck(
    id,
    DECK.map((c) => (c === a ? b : c)),
  );
type Faces = Partial<Record<StatName, (SupportType | 'none' | null)[]>>;
const menus = (...list: Faces[]): MenuFaces[] =>
  list.map((faces, k) => ({ turn: 37 + k, visit: `m${k}`, faces }));
/** 37·38·39턴. 37턴에는 스피드 한 장이 어느 훈련에도 없었다 */
const CAMP: Faces[] = [
  {
    speed: ['stamina'],
    stamina: ['wit'],
    power: ['group', 'speed'],
    guts: [],
    wit: ['stamina'],
  },
  {
    speed: ['stamina', 'speed'],
    stamina: [],
    power: ['speed'],
    guts: ['stamina', 'wit'],
    wit: ['group'],
  },
  {
    speed: ['speed', 'stamina'],
    stamina: ['group', 'stamina'],
    power: [],
    guts: ['wit', 'speed'],
    wit: [],
  },
];
/** `카드:단계` */
const seen = (...list: string[]): SeenOwner[] =>
  list.map((x) => {
    const [id, step] = x.split(':');
    return { kind: 'support', id: id!, eventId: x, step: step ? Number(step) : null };
  });
const trainee = (id: string): SeenOwner => ({ kind: 'chara', id, eventId: `c${id}`, step: null });
const evidence = (x: Partial<DeckEvidence> = {}): DeckEvidence => ({
  menus: menus(...CAMP),
  events: [],
  scenario: null,
  ...x,
});
const guess = (list: DeckCandidate[], e: DeckEvidence) => guessDeck(list, e, typeOf);
const FOUR = seen('speed-1:2', 'stamina-1:1', 'wit-1:3', 'group-1:1');

describe('유형', () => {
  it('구성이 같은 덱이면 세 턴 만에 다 본다. 같은 유형만 바꾼 덱은 가리지 못한다', () => {
    const known = (n: number, d = deck('a')) =>
      deckFit(d, evidence({ menus: menus(...CAMP.slice(0, n)) }), typeOf);
    expect(known(2)).toMatchObject({ typesKnown: false, against: null });
    expect(known(3)).toMatchObject({ typesKnown: true, against: null });
    expect(known(3, swap('b', 'speed-2', 'speed-9'))).toMatchObject({ typesKnown: true });
  });
  it('유형이 다른 덱은 두 턴에서 어긋나면 뺀다. 한 번이면 의심만 하고 순서를 뒤로 둔다', () => {
    const other = swap('b', 'speed-2', 'power-1');
    const at = (n: number) =>
      guess([other, deck('a')], evidence({ menus: menus(...CAMP.slice(0, n)) }));
    expect(at(1).fits.map((f) => f.id)).toEqual(['b', 'a']);
    expect(at(2).fits.map((f) => [f.id, f.against])).toEqual([
      ['a', null],
      ['b', 'doubt'],
    ]);
    expect(at(3)).toMatchObject({ kind: 'likely', out: [{ id: 'b', against: 'out' }] });
  });
  it('한 턴을 잘못 읽어도 맞는 덱을 끝까지 막지 않는다. 구성을 다 본 뒤에는 두 턴도 의심까지만이다', () => {
    const bad: Faces = { speed: ['power', null], guts: ['none'] };
    const at = (...list: Faces[]) =>
      guess([deck('a')], evidence({ menus: menus(...list), events: FOUR }));
    expect(at(bad).fits[0]).toMatchObject({ against: 'doubt' });
    expect(at(bad, bad)).toMatchObject({ kind: 'none', out: [{ id: 'a' }] });
    expect(at(bad, ...CAMP).kind).toBe('sure');
    expect(at(bad, bad, ...CAMP)).toMatchObject({ kind: 'likely', fits: [{ against: 'doubt' }] });
  });
  it('같은 턴의 메뉴를 두 번 열어도 얼굴을 더하지 않고, 같은 턴의 어긋남은 한 번으로 센다', () => {
    const twice = [0, 1].map((k) => ({
      turn: 40,
      visit: `v${k}`,
      faces: { speed: ['speed'], wit: ['speed'], guts: ['speed'] } as Faces,
    }));
    expect(deckFit(deck('a'), evidence({ menus: twice }), typeOf).against).toBe('doubt');
    const one = [0, 1].map((k) => ({
      turn: 40,
      visit: `v${k}`,
      faces: { [k ? 'wit' : 'speed']: ['speed', 'speed'] } as Faces,
    }));
    expect(deckFit(deck('a'), evidence({ menus: one }), typeOf).against).toBeNull();
  });
  it('모르는 칸은 어느 유형이든 될 수 있다. 그 덱은 저절로 넣지 않는다', () => {
    for (const hole of [null, '?']) {
      const g = guess([swap('a', 'speed-2', hole)], evidence({ events: FOUR }));
      expect(g).toMatchObject({ kind: 'likely', fits: [{ against: null, typesKnown: false }] });
    }
  });
});

describe('이벤트의 주인', () => {
  it('덱에 없는 카드의 이벤트 하나로는 빼지 않는다. 첫 이벤트는 의심하지도 않는다', () => {
    const at = (...list: string[]) =>
      deckFit(deck('a'), evidence({ events: seen(...list) }), typeOf);
    expect(at('guts-9:1')).toMatchObject({ against: null, strangers: [] });
    expect(at('guts-9:2')).toMatchObject({ against: 'doubt', strangers: ['guts-9'] });
    expect(at('guts-9:1', 'guts-9:2')).toMatchObject({ against: 'out', strangers: ['guts-9'] });
    // 같은 이벤트를 거듭 읽은 것은 하나다
    expect(at('guts-9:1', 'guts-9:1').against).toBeNull();
  });
  it('모르는 칸이 있으면 그만큼은 어긋난 것이 아니다', () => {
    const hole = swap('a', 'wit-1', null);
    const two = seen('wit-9:1', 'wit-9:2');
    expect(deckFit(hole, evidence({ events: two }), typeOf).against).toBeNull();
    const more = [...two, ...seen('guts-9:1', 'guts-9:2')];
    expect(deckFit(hole, evidence({ events: more }), typeOf).against).toBe('out');
  });
});

describe('저절로 넣을지', () => {
  it('유형 구성과 서포트 4장을 확인하면 정한다. 3장이거나 유형을 덜 봤으면 아니다', () => {
    const g = guess([deck('a')], evidence({ events: FOUR }));
    expect(g).toMatchObject({ kind: 'sure', fits: [{ id: 'a' }], twins: [] });
    expect(g.fits[0]!.unconfirmed).toEqual(['speed-2', 'stamina-2']);
    expect(guess([deck('a')], evidence({ events: FOUR.slice(1) })).kind).toBe('likely');
    const few = evidence({ events: FOUR, menus: menus(...CAMP.slice(0, 2)) });
    expect(guess([deck('a')], few).kind).toBe('likely');
  });
  it('한 장만 다른 덱이 후보에 함께 있으면, 그 자리의 카드를 확인해야 정한다', () => {
    const near = swap('b', 'speed-2', 'speed-9');
    expect(guess([deck('a'), near], evidence({ events: FOUR })).kind).toBe('likely');
    const with9 = guess([deck('a'), near], evidence({ events: [...FOUR, ...seen('speed-9:1')] }));
    expect(with9).toMatchObject({ kind: 'sure', fits: [{ id: 'b' }, { id: 'a' }] });
    // 둘 다 봤으면 하나는 덱 밖의 카드다. 어느 쪽인지 모른다
    const both = [...FOUR, ...seen('speed-9:1', 'speed-2:1')];
    expect(guess([deck('a'), near], evidence({ events: both })).kind).toBe('likely');
  });
  it('바꾼 카드가 드러나면 정하지 않고, 정한 뒤라도 두 번째에 빠진다', () => {
    const at = (...list: string[]) =>
      guess([deck('a')], evidence({ events: [...FOUR, ...seen(...list)] }));
    expect(at('speed-9:2').kind).toBe('likely');
    expect(at('speed-9:2', 'speed-9:3')).toMatchObject({ kind: 'none', out: [{ id: 'a' }] });
  });
  it('서포트가 똑같은 다른 후보는 가릴 수 없다고 알린다. 자리의 순서는 보지 않는다', () => {
    const twin = deck('b', [...DECK].reverse());
    expect(guess([deck('a'), twin], evidence({ events: FOUR }))).toMatchObject({
      kind: 'sure',
      fits: [{ id: 'a' }, { id: 'b' }],
      twins: ['b'],
    });
  });
  it('후보가 없거나 모두 빠지면 none이다', () => {
    expect(guess([], evidence())).toMatchObject({ kind: 'none', fits: [], out: [] });
    const wrong = deck(
      'a',
      DECK.map((c) => c.replace(/speed|stamina/, 'power')),
    );
    expect(guess([wrong], evidence())).toMatchObject({ kind: 'none', out: [{ id: 'a' }] });
  });
});

describe('순서', () => {
  it('근거가 없으면 받은 순서이고, 확인한 카드가 많은 덱이 먼저다', () => {
    const list = [swap('b', 'speed-1', 'speed-9'), deck('a')];
    const none = evidence({ menus: [] });
    expect(guess(list, none).fits.map((f) => f.id)).toEqual(['b', 'a']);
    const one = evidence({ menus: [], events: seen('speed-1:1') });
    expect(guess(list, one).fits.map((f) => f.id)).toEqual(['a', 'b']);
  });
  it('육성마와 시나리오는 순서에만 쓴다: 같은 덱으로 다른 육성마를 키울 수 있다', () => {
    const list = [
      deck('b', DECK, { trainee: '2', scenario: 'ura' }),
      deck('a', DECK, { trainee: '1', scenario: 'mujinto' }),
    ];
    const g = guess(list, evidence({ events: [...FOUR, trainee('1')], scenario: 'mujinto' }));
    expect(g).toMatchObject({ kind: 'sure', trainee: '1', twins: ['b'] });
    expect(g.fits.map((f) => [f.id, f.trainee, f.scenario])).toEqual([
      ['a', true, true],
      ['b', false, false],
    ]);
    const two = evidence({ events: [trainee('1'), trainee('2')] });
    expect(guess(list, two)).toMatchObject({ trainee: null });
  });
});

describe('근거 모으기', () => {
  const partner = (type: TrainingPartner['type']) => ({ type }) as TrainingPartner;
  it('메뉴마다 모으고, 같은 훈련을 다시 읽으면 나중 것이다. 못 읽은 것은 더하지 않는다', () => {
    const read = (key: string, selected: StatName, types?: TrainingPartner['type'][]) => ({
      key,
      selected,
      ...(types && { partners: types.map(partner) }),
    });
    let m: readonly MenuFaces[] = [];
    m = withFaces(m, 40, read('m1:speed', 'speed', [null]));
    m = withFaces(m, 40, read('m1:speed', 'speed', ['wit', 'none']));
    m = withFaces(m, 40, read('m1:guts', 'guts', []));
    m = withFaces(m, 41, read('m2:speed', 'speed', ['friend']));
    expect(m).toEqual([
      { turn: 40, visit: 'm1', faces: { speed: ['wit', 'none'], guts: [] } },
      { turn: 41, visit: 'm2', faces: { speed: ['friend'] } },
    ]);
    expect(withFaces(m, 41, read('m2:wit', 'wit'))).toBe(m);
    expect(withFaces(m, 0, read('m3:wit', 'wit', ['wit']))).toBe(m);
  });
  const title = (id: string, owner: 'support' | 'chara', ownerId: string, nameKo: string) =>
    ({ id, owner, ownerId, nameKo }) as TrainingEventTitle;
  it('주인이 하나뿐이고 뚜렷이 맞는 제목만 쓴다', () => {
    const look = buildOwnerLookup(
      [
        title('s1', 'support', '1', '월하의 뱀파이어 이야기'),
        title('s2', 'support', '2', '드림은 점보 사이즈로!'),
        title('s3', 'support', '3', '드림은 점보 사이즈로!'),
        title('c4', 'chara', '4', '달려라, 최속의 끝으로'),
        title('s5', 'support', '5', '새해 첫 참배길'),
      ],
      ['새해 첫 참배'],
      (id) => (id === 's1' ? 2 : null),
    );
    expect(look('월하의 뱀파이어 이야기')).toEqual({
      kind: 'support',
      id: '1',
      eventId: 's1',
      step: 2,
    });
    expect(look('월하의 뱀피이어 이야기')).toMatchObject({ id: '1' });
    expect(look('달려라 최속의 끝으로')).toMatchObject({ kind: 'chara', id: '4', step: null });
    // 여러 카드의 제목, 잘린 제목, 공통 이벤트와 비슷한 제목, 자료에 없는 제목
    for (const raw of [
      '드림은 점보 사이즈로!',
      '월하의 뱀파이어',
      '새해 첫 참배긴',
      '모르는 이벤트',
      '',
      null,
    ])
      expect(look(raw)).toBeNull();
  });
});
