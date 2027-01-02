/** 화면에서 본인을 알아보고 줄을 나누기: 위쪽 초상이 우리 창에 가렸을 때(D405) */
import { describe, expect, it } from 'vitest';
import type { FactorOwner } from '@uma/schema/capture';
import type { FactorCardHit, FrameInfo, Rect } from '@uma/vision';
import type { AnalyzedFrame, FrameAnalyzerPort, RecognizerContext } from '../registry.ts';
import { factorRecognizer } from './factor.ts';

const LIST: Rect = { x: 100, y: 400, width: 300, height: 400 };
/** 위쪽 초상을 덮는 버블 */
const BUBBLE: Rect = { x: 40, y: 80, width: 120, height: 120 };
const PITCH = 0.108 * LIST.width;

interface Uma {
  card: string;
  /** 초상 그림의 밝기(서로 다르게) */
  face: [number, number];
  /** 줄마다 왼쪽·오른쪽 이름. ''은 빈칸(홀수로 끝난 줄의 오른쪽) */
  names: string[];
  /** 부모의 첫 줄(파랑·분홍)이 시작하는 칸 */
  parent?: number;
  /** 부모의 첫 줄부터 더 벌어진 간격(줄 간격 대비) */
  apart?: number;
  /** 부모의 초상으로 알아볼 카드. 없으면 못 알아본다 */
  parentCard?: string;
  /** n번째 초상 대조에서 나온 카드와 일치 수. 없으면 자기 카드와 뚜렷이 맞는다 */
  hits?: (n: number) => { id: string; count: number }[];
}
const A: Uma = {
  card: '111601',
  face: [20, 220],
  names: ['스피드', '중거리', '첫째 고유기', '일본 더비', '직선 회복', '아리마 기념'],
};
const B: Uma = {
  card: '110501',
  face: [230, 40],
  names: ['근성', '마일', '둘째 고유기', '재팬 컵', '코너 가속', '오사카배'],
};

interface Shot {
  uma: Uma;
  covered?: boolean;
  /** 목록을 덮은 우리 창 */
  panel?: Rect;
  /** 다른 화면에서 막 들어왔다 */
  entered?: boolean;
  /** 스크롤을 놓쳤다 */
  broken?: boolean;
  /** 움직였고, 칸의 모양이 맞아 스크롤로 설명됐다 */
  moved?: boolean;
  /** 이 프레임에서만 바탕색을 다르게 읽은 칸 */
  misread?: Record<number, FactorCardHit['color']>;
  /** 이 프레임에서만 세로로 어긋나게 찾은 칸 */
  shift?: Record<number, number>;
  /** 이 프레임에서만 같은 칸을 한 번 더 찾았고, 그때의 바탕색 */
  twice?: Record<number, FactorCardHit['color']>;
}

/** 프레임을 차례로 보이고, 인자마다 마지막으로 정한 주인을 돌려준다 */
async function watch(shots: Shot[]): Promise<Map<string, FactorOwner>> {
  const recognizer = factorRecognizer({ people: true });
  let shot = shots[0]!;
  let matches = 0;
  const image = (width: number, height: number, at: (y: number) => readonly number[]) => {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) data.set([...at(y), 255], (y * width + x) * 4);
    return { width, height, data };
  };
  const lineY = (i: number) => {
    const { parent = Infinity, apart = 0 } = shot.uma;
    return LIST.y + 20 + (Math.floor(i / 2) + (i < parent ? 0 : apart)) * PITCH;
  };
  const first = (i: number) => i < 2 || i - (i % 2) === shot.uma.parent;
  /** 이름 번호마다의 칸. 빈칸도 자리를 둔다 */
  const cards = (): FactorCardHit[] =>
    shot.uma.names.map((_, i) => {
      const column = i % 2;
      const y = lineY(i) + (shot.shift?.[i] ?? 0);
      const x = LIST.x + column * 150;
      return {
        column,
        name: { x: x + 18, y: y - 10, width: 120, height: 14 },
        band: { x, y: y + 5, width: 150, height: 8 },
        center: { x: x + 75, y },
        stars: 2,
        color:
          shot.misread && i in shot.misread
            ? shot.misread[i]!
            : first(i)
              ? column
                ? 'red'
                : 'blue'
              : 'white',
        whiteText: false,
        background: [0, 0, 0],
      };
    });
  /** 목록 안의 초상: 본인과 부모의 첫 줄 옆에만 있다. 한 줄 어긋난 자리에서도 반쯤 보여 맞는다 */
  const inList = (r: Rect) => {
    const { card, parent, parentCard } = shot.uma;
    const beside = (line: number) => Math.abs(r.y + 21 - lineY(line)) < PITCH * 1.1;
    const id = beside(0) ? card : parent !== undefined && beside(parent) ? parentCard : undefined;
    return [{ hits: id ? [{ id, count: 80 }] : [] }];
  };
  const analyzer = {
    async crop(_id: number, r: Rect) {
      // 목록 위 끝에 걸친 자리는 초록 '인자' 띠, 그 위는 초상
      if (r.width === LIST.width)
        return image(40, 20, (y) => (y < 8 ? [140, 216, 40] : [250, 250, 250]));
      // 카드 썸네일: 이름마다 다른 가로줄 무늬
      const card = cards().findIndex(
        (c) => c.name.y === r.y && c.name.x > r.x && c.name.x < r.x + 60,
      );
      if (card >= 0) {
        const seed = [...shot.uma.names[card]!].reduce(
          (n, c) => (n * 31 + c.charCodeAt(0)) % 9973,
          7,
        );
        return image(120, 30, (y) => Array(3).fill((seed * (y + 1) * (y + 3)) % 251));
      }
      return image(20, 20, (y) => Array(3).fill(shot.uma.face[y < 10 ? 0 : 1]));
    },
    match: async (_id: number, r: Rect) =>
      r.y >= LIST.y
        ? inList(r)
        : [{ hits: shot.uma.hits?.(matches++) ?? [{ id: shot.uma.card, count: 80 }] }],
    factorCards: async () => {
      const found = cards();
      const again = Object.entries(shot.twice ?? {}).map(([i, color]) => ({
        ...found[+i]!,
        color,
      }));
      return [...found.filter((_, i) => shot.uma.names[i]), ...again];
    },
    factorNames: async (_id: number, hits: { name: Rect }[]) =>
      hits.map((h) => ({
        ...image(1, 1, () => [0, 0, 0]),
        text: shot.uma.names[
          cards().findIndex((c) => c.name.x === h.name.x && c.name.y === h.name.y)
        ],
      })),
  } as unknown as FrameAnalyzerPort;
  const ctx = {
    analyzer,
    ocr: { recognize: async (i: { text: string }) => ({ text: i.text, lines: [] }) },
    signal: new AbortController().signal,
    options: { factorNames: [...A.names, ...B.names, '도쿄 우준', '안자 기념'] },
  } as unknown as RecognizerContext;
  const owners = new Map<string, FactorOwner>();
  for (const [index, s] of shots.entries()) {
    shot = s;
    const info = {
      id: index,
      width: 500,
      height: 1000,
      area: { x: 0, y: 0, width: 500, height: 1000 },
      list: LIST,
      layout: { columns: 2 },
      scroll: s.entered ? null : { dy: 0, ok: !s.broken, error: s.broken ? 60 : s.moved ? 10 : 0 },
      occlusions: [...(s.covered ? [BUBBLE] : []), ...(s.panel ? [s.panel] : [])],
    } as unknown as FrameInfo;
    const frame: AnalyzedFrame = { index, at: index, info, kindChanged: !!s.entered };
    for (const e of await recognizer.recognize(frame, ctx))
      if (e.type === 'factor' && e.name && e.owner) owners.set(e.name, e.owner);
  }
  return owners;
}
const times = (n: number, s: Shot, first: Partial<Shot> = {}): Shot[] =>
  Array.from({ length: n }, (_, i) => (i ? s : { ...s, ...first }));

describe('초상이 가려진 채 다른 개체를 열었을 때(D405)', () => {
  it('다른 화면에 다녀와 연 개체에 앞 개체의 카드를 붙이지 않고, 한 사람으로 합치지도 않는다', async () => {
    const got = await watch([
      ...times(3, { uma: A }, { entered: true }),
      ...times(3, { uma: B, covered: true }, { entered: true }),
    ]);
    const [a, b] = [got.get('스피드')!, got.get('근성')!];
    expect(a).toMatchObject({ role: 'self', cardId: A.card });
    expect(b).toMatchObject({ role: 'self', cardId: null });
    expect(b.id).not.toBe(a.id);
  });

  it('화면 종류가 그대로인 채 스크롤이 끊기며 바뀌어도 마찬가지다', async () => {
    const got = await watch([
      ...times(3, { uma: A }, { entered: true }),
      ...times(3, { uma: B, covered: true }, { broken: true }),
    ]);
    expect(got.get('근성')).toMatchObject({ role: 'self', cardId: null });
    expect(got.get('근성')!.id).not.toBe(got.get('스피드')!.id);
  });

  it('버블을 치우면 그 개체의 초상으로 카드를 안다', async () => {
    const got = await watch([
      ...times(3, { uma: A }, { entered: true }),
      ...times(2, { uma: B, covered: true }, { entered: true }),
      ...times(2, { uma: B }),
    ]);
    expect(got.get('스피드')!.cardId).toBe(A.card);
    expect(got.get('근성')!.cardId).toBe(B.card);
  });

  it('이미 알아본 개체는 도중에 초상이 가려도 그대로다', async () => {
    const got = await watch([
      ...times(2, { uma: A }, { entered: true }),
      ...times(3, { uma: A, covered: true }),
    ]);
    expect(got.get('아리마 기념')).toMatchObject({ role: 'self', cardId: A.card });
  });
});

describe('초상이 가려진 채 스크롤로 설명된 목록(D492)', () => {
  const moved = { covered: true, moved: true };
  /** A의 목록에서 앞의 n칸만 다른 이름인 화면 */
  const differing = (n: number): Uma => ({
    ...A,
    names: A.names.map((name, i) => (i < n ? B.names[i]! : name)),
  });
  const after = async (uma: Uma) =>
    watch([...times(3, { uma: A }, { entered: true }), ...times(3, { uma, covered: true }, moved)]);

  it('이미 세 번 읽은 줄이라도 이름이 달라졌으면 다른 목록이다', async () => {
    const got = await after(B);
    expect(got.get('근성')).toMatchObject({ role: 'self', cardId: null });
    expect(got.get('근성')!.id).not.toBe(got.get('스피드')!.id);
  });

  it('한 칸만 어긋난 것은 잘못 본 것으로 넘기고, 절반이 어긋나면 다른 목록이다', async () => {
    expect((await after(differing(1))).has('근성')).toBe(false);
    expect((await after(differing(2))).has('근성')).toBe(false);
    expect((await after(differing(3))).has('근성')).toBe(true);
  });

  it('견줄 칸이 둘뿐이고 하나만 같으면 다른 목록이다: 같은 인자를 우연히 가졌을 수 있다', async () => {
    const two = (names: string[]) => after({ ...A, names });
    expect((await two([A.names[0]!, B.names[1]!])).has('마일')).toBe(true);
    expect((await two(A.names.slice(0, 2))).size).toBe(A.names.length);
  });
});

describe('게임의 초상이 도감 그림과 달라 조금만 맞는 카드(D494)', () => {
  /** A를 보다가 가린 채 B로 넘기고, 패널을 접어 초상을 다시 보인다 */
  const revealed = async (hits: Uma['hits'], frames = 3) => {
    const b = { ...B, hits };
    return watch([
      ...times(3, { uma: A }, { entered: true }),
      ...times(3, { uma: b, covered: true }, { broken: true }),
      ...times(frames, { uma: b }),
    ]);
  };
  const weak = (id: string, count = 10) => ({ id, count });

  it('같은 카드 하나만 거듭 맞으면 추정으로만 적는다. 확실한 카드로는 내지 않는다', async () => {
    const got = await revealed(() => [weak(B.card)]);
    expect(got.get('근성')).toMatchObject({ role: 'self', cardId: null, guessId: B.card });
    expect(got.get('스피드')).toMatchObject({ role: 'self', cardId: A.card });
    expect(got.get('근성')!.id).not.toBe(got.get('스피드')!.id);
  });

  it('한 번뿐이거나, 읽을 때마다 다르거나, 다른 카드도 비슷하게 맞으면 모름이다', async () => {
    const unknown = async (hits: Uma['hits'], frames?: number) => {
      const owner = (await revealed(hits, frames)).get('근성')!;
      expect(owner.cardId).toBeNull();
      expect(owner).not.toHaveProperty('guessId');
    };
    await unknown(() => [weak(B.card)], 1);
    await unknown((n) => [weak(`10000${n}`)]);
    await unknown(() => [weak(B.card, 12), weak(A.card, 9)]);
    await unknown(() => []);
  });

  it('사이에 다른 카드가 한 번 끼어도, 세 번 가운데 두 번 나온 카드다', async () => {
    const got = await revealed((n) => [weak(n === 1 ? '999901' : B.card)]);
    expect(got.get('근성')).toMatchObject({ cardId: null, guessId: B.card });
  });

  it('뚜렷이 맞는 카드가 나오면 그것을 쓴다', async () => {
    const got = await revealed((n) => [n < 2 ? weak('999901') : { id: B.card, count: 80 }]);
    expect(got.get('근성')!.cardId).toBe(B.card);
    expect(got.get('근성')).not.toHaveProperty('guessId');
  });

  it('세 번 못 알아본 초상도 가렸다가 다시 보이면 다시 본다', async () => {
    const b: Uma = { ...B, hits: (n) => (n < 3 ? [] : [{ id: B.card, count: 80 }]) };
    const open = times(5, { uma: b }, { entered: true });
    expect((await watch(open)).get('근성')!.cardId).toBeNull();
    const again = [...open, { uma: b, covered: true }, { uma: b }];
    expect((await watch(again)).get('근성')!.cardId).toBe(B.card);
  });
});

describe('한 프레임에서 바탕색을 잘못 읽은 줄(D500)', () => {
  const cover = { covered: true };
  /** A를 보다가 가린 채 B로 넘기고, 패널을 접어 초상을 다시 보인다. 그사이 한 프레임만 misread대로 읽는다 */
  const switched = (uma: Uma, misread: Shot['misread'], at: 'first' | 'covered' | 'revealed') => {
    const flash = (when: typeof at) => (when === at ? { misread } : {});
    return watch([
      ...times(3, { uma: A }, { entered: true }),
      { uma, ...cover, broken: true, ...flash('first') },
      ...times(2, { uma, ...cover }),
      { uma, ...cover, ...flash('covered') },
      ...times(2, { uma }),
      { uma, ...flash('revealed') },
      ...times(3, { uma }),
    ]);
  };
  const idsOf = (got: Map<string, FactorOwner>, names: string[]) =>
    new Set(names.map((n) => got.get(n)!.id));

  it('흰 줄이 한 번 파랑·분홍으로 읽혀도 그 아래를 계승 근원으로 떼지 않는다', async () => {
    const misreads: Shot['misread'][] = [{ 4: 'blue' }, { 5: 'red' }, { 2: 'blue', 3: 'red' }];
    for (const misread of misreads)
      for (const at of ['first', 'covered', 'revealed'] as const) {
        const got = await switched(B, misread, at);
        for (const [i, name] of B.names.entries())
          expect(got.get(name), `${name} ${at}`).toMatchObject({
            role: 'self',
            cardId: B.card,
            row: Math.floor(i / 2),
          });
        expect(idsOf(got, B.names).size).toBe(1);
        // 앞 사람의 줄과 섞이지 않는다
        expect(idsOf(got, [...A.names, ...B.names]).size).toBe(2);
      }
  });

  it('진짜 부모의 첫 줄은 한 번 흰색으로 읽혀도 그대로 가른다', async () => {
    for (const at of ['first', 'covered', 'revealed'] as const) {
      const got = await switched({ ...B, parent: 4 }, { 4: 'white', 5: 'white' }, at);
      const [self, parent] = [B.names.slice(0, 4), B.names.slice(4)];
      for (const name of self) expect(got.get(name)!.role).toBe('self');
      for (const name of parent) expect(got.get(name)).toMatchObject({ role: 'ancestor', row: 0 });
      expect(idsOf(got, self).size).toBe(1);
      expect(idsOf(got, parent).size).toBe(1);
    }
  });

  describe('색이 갈려도 진짜 부모의 첫 줄은 본인에게 섞지 않는다', () => {
    const P: Uma = { ...B, parent: 4 };
    const white = { 4: 'white', 5: 'white' } as const;
    const expectParent = (got: Map<string, FactorOwner>, cardId: string | null = null) => {
      for (const name of B.names.slice(0, 4)) expect(got.get(name)!.role).toBe('self');
      for (const name of B.names.slice(4))
        expect(got.get(name), name).toMatchObject({ role: 'ancestor', cardId, row: 0 });
      expect(idsOf(got, B.names.slice(4)).size).toBe(1);
    };

    it('흰색이 먼저 나오고 같은 수로 갈린 채 화면을 벗어나도 가른다', async () => {
      for (const n of [1, 2])
        expectParent(
          await watch([
            ...times(n, { uma: P, misread: white }, { entered: true }),
            ...times(n, { uma: P }),
          ]),
        );
    });

    it('흰색이 더 많아도 그 줄 옆의 초상을 알아봤으면 가른다', async () => {
      const uma = { ...P, parentCard: A.card };
      const shots = [
        ...times(3, { uma, misread: white }, { entered: true }),
        { uma },
        ...times(2, { uma, misread: white }),
      ];
      expectParent(await watch(shots), A.card);
    });

    it('처음 색을 읽은 자리가 앞에서 본 자리와 반 줄 넘게 어긋나도 가른다', async () => {
      // 이름이 가려 색을 모르는 채 열 번 본 뒤, 어긋난 자리에서 색을 처음 읽는다
      const unread = { 4: null, 5: null };
      const shift = { 4: 17.9, 5: 17.9 };
      const before = times(10, { uma: P, misread: unread }, { entered: true });
      expectParent(await watch([...before, { uma: P, shift }]));
      expectParent(await watch([...before, { uma: P, shift }, ...times(5, { uma: P })]));
    });

    it('두 칸의 평균 자리가 조금 달라도, 함께 어긋난 프레임에서 두 사람으로 가르지 않는다', async () => {
      const unread = { 4: null, 5: null };
      const before = times(10, { uma: P, misread: unread, shift: { 5: 1 } }, { entered: true });
      const jump = { uma: P, shift: { 4: 17.9, 5: 17.9 } };
      expectParent(await watch([...before, jump]));
      expectParent(await watch([...before, jump, ...times(5, { uma: P })]));
      // 왼쪽을 흰색으로 읽어 오른쪽 칸으로만 첫 줄을 찾았을 때
      const right = { ...jump, misread: { 4: 'white' } } as const;
      expectParent(await watch([...before, right]));
      expectParent(await watch([...before, right, ...times(5, { uma: P })]));
    });

    describe('오른쪽 칸이 가려 있다가 처음 보이는 프레임에서', () => {
      const panel = { x: 250, y: 473, width: 150, height: 26 };
      const before = { uma: P, misread: { 4: null, 5: null }, panel };
      it.each<[string, number, Shot['shift'], Partial<Shot>]>([
        ['왼쪽과 함께 튀어도', 10, {}, { shift: { 4: 17.9, 5: 17.9 } }],
        [
          '왼쪽만 쌓인 자리와 반대로 어긋나고 흰색으로 읽혀도',
          10,
          { 4: 13 },
          { shift: { 5: -9 }, misread: { 5: 'white' } },
        ],
        [
          '쌓인 자리와는 반 줄 넘게 벌어져도',
          15,
          { 4: 13 },
          { shift: { 4: -4.5, 5: -9 }, misread: { 5: 'white' } },
        ],
      ])('두 칸 모두 부모의 첫 줄이다: %s', async (_, count, shift, jump) => {
        for (const more of [0, 5])
          expectParent(
            await watch([
              ...times(count, { ...before, shift }, { entered: true }),
              { uma: P, ...jump },
              ...times(more, { uma: P }),
            ]),
          );
      });
    });
  });

  describe('한 줄의 두 칸이 세로로 어긋나도 한 줄로 본다', () => {
    const P: Uma = { ...B, parent: 4 };
    const apart = (n: number) => ({ 4: n, 5: -n });
    const unread = { 4: null, 5: null };
    const expectOneParent = (got: Map<string, FactorOwner>) => {
      for (const name of B.names.slice(0, 4)) expect(got.get(name)!.role).toBe('self');
      for (const [column, name] of B.names.slice(4).entries())
        expect(got.get(name), name).toMatchObject({ role: 'ancestor', row: 0, column });
      expect(idsOf(got, B.names.slice(4)).size).toBe(1);
    };
    const before: Shot = { uma: P, entered: true, misread: unread, shift: apart(12) };

    it('오른쪽을 흰색으로 읽어도 오른쪽 칸을 본인에게 섞지 않는다', async () => {
      expectOneParent(await watch([before, { uma: P, misread: { 5: 'white' }, shift: apart(6) }]));
    });

    it('양쪽 색을 다 읽어도 두 사람으로 가르지 않는다', async () => {
      expectOneParent(await watch([before, { uma: P, shift: apart(6) }]));
    });
  });

  it.each([
    ['오른쪽을 흰색으로 읽어도', { 5: 'white' }],
    ['양쪽 색을 다 읽어도', {}],
  ] as [string, Shot['misread']][])(
    '부모의 두 줄이 제각각 어긋나도 한 사람이다: %s',
    async (_, misread) => {
      const names = [...B.names, '도쿄 우준', '안자 기념'];
      const uma: Uma = { ...B, names, parent: 4 };
      const shift = { 4: 10, 5: -5, 6: 6, 7: -9 };
      for (const more of [0, 3]) {
        const got = await watch([
          { uma, entered: true, shift, misread },
          ...times(more, { uma, misread }),
        ]);
        for (const name of names.slice(0, 4)) expect(got.get(name)!.role).toBe('self');
        for (const name of names.slice(4)) expect(got.get(name)!.role, name).toBe('ancestor');
        expect(idsOf(got, names.slice(4)).size).toBe(1);
        // 어긋난 한 프레임만으로는 줄 번호가 밀릴 수 있다. 바로 선 프레임이 쌓이면 제자리로 온다
        if (more) expect(names.slice(4).map((n) => got.get(n)!.row)).toEqual([0, 0, 1, 1]);
      }
    },
  );

  describe('홀수로 끝나는 목록', () => {
    const roles = (got: Map<string, FactorOwner>, names: string[]) =>
      names.filter(Boolean).map((n) => [n, got.get(n)!.role]);
    const all = (names: string[], role: string) => names.filter(Boolean).map((n) => [n, role]);

    it.each([
      ['왼쪽을 흰색으로 읽어도', { 4: 'white' }],
      ['양쪽 색을 다 읽어도', {}],
    ] as [string, Shot['misread']][])(
      '부모의 첫 줄과 그 아래 홀수 끝줄이 어긋나도 한 사람이다: %s',
      async (_, misread) => {
        const names = [...B.names, '도쿄 우준'];
        const uma: Uma = { ...B, names, parent: 4, apart: 0.69 };
        const mine = names.slice(4);
        const shift = { 4: -10, 5: 5, 6: -14 };
        for (const more of [0, 3]) {
          const got = await watch([
            { uma, entered: true, shift, misread },
            ...times(more, { uma, misread }),
          ]);
          expect(roles(got, names.slice(0, 4))).toEqual(all(names.slice(0, 4), 'self'));
          expect(roles(got, mine)).toEqual(all(mine, 'ancestor'));
          expect(idsOf(got, mine).size).toBe(1);
          if (more) expect(mine.map((n) => got.get(n)!.row)).toEqual([0, 0, 1]);
        }
      },
    );

    it('왼쪽 칸이 가렸다가 흰색으로 읽혀도 부모의 줄을 본인에게 섞지 않는다', async () => {
      const names = [...B.names, '도쿄 우준'];
      const shift = { 4: -10, 5: 5, 6: -14 };
      const uma: Uma = { ...B, names, parent: 4, apart: 0.69 };
      const hidden: Uma = { ...uma, names: names.map((n, i) => (i === 4 ? '' : n)) };
      const got = await watch([
        { uma: hidden, entered: true, shift },
        { uma, shift, misread: { 4: 'white' } },
      ]);
      expect(roles(got, names.slice(4))).toEqual(all(names.slice(4), 'ancestor'));
      expect(idsOf(got, names.slice(4)).size).toBe(1);
    });

    it('오른쪽 칸을 우리 창이 덮은 줄이 어긋나도, 왼쪽 두 칸의 줄 번호가 겹치지 않는다', async () => {
      const names = [...B.names, '도쿄 우준', '안자 기념'];
      const uma: Uma = { ...B, names, parent: 4 };
      const panel = { x: 250, y: 473, width: 150, height: 26 };
      const got = await watch([{ uma, entered: true, panel, shift: { 4: 10, 7: -8 } }]);
      expect(got.has(names[5]!)).toBe(false);
      for (const i of [4, 6, 7]) expect(got.get(names[i]!)!.role, names[i]).toBe('ancestor');
      expect([4, 6].map((i) => got.get(names[i]!)!.row)).toEqual([0, 1]);
    });

    it('앞사람의 홀수 끝줄은 바로 아래(1.69줄)에서 시작하는 사람에게 넘어가지 않는다', async () => {
      const next = ['도쿄 우준', '안자 기념'];
      const self = [...B.names.slice(0, 5), ''];
      const cases: [Record<number, number>, Shot['misread']][] = [
        [{ 4: 15, 7: -17 }, { 6: 'white' }],
        [{ 4: 8, 7: -10 }, { 6: 'white' }],
        [{ 4: 15, 7: -15 }, {}],
      ];
      for (const tail of [[], [B.names[5]!]])
        for (const [shift, misread] of cases)
          for (const more of [0, 3]) {
            const uma: Uma = { ...B, names: [...self, ...next, ...tail], parent: 6, apart: 0.69 };
            const got = await watch([
              { uma, entered: true, shift, misread },
              ...times(more, { uma, misread }),
            ]);
            const mine = [...next, ...tail];
            expect(roles(got, self)).toEqual(all(self, 'self'));
            expect(roles(got, mine)).toEqual(all(mine, 'ancestor'));
            // 첫 줄을 처음 본 칸이 반 줄 넘게 튀었으면 줄 번호는 밀린 채 남을 수 있다
            const steady = Object.values(shift).every((d) => Math.abs(d) < PITCH / 2);
            if (more && steady)
              expect(mine.map((n) => got.get(n)!.row)).toEqual([0, 0, 1].slice(0, mine.length));
            expect(idsOf(got, mine).size).toBe(1);
          }
    });
  });

  it('부모 바로 위의 잘못 읽은 본인 줄은, 부모의 초상이 걸쳐 맞아도 떼지 않는다', async () => {
    const parent = A.names.slice(0, 2);
    const uma: Uma = { ...B, names: [...B.names, ...parent], parent: 6, parentCard: A.card };
    for (const at of ['first', 'covered', 'revealed'] as const) {
      const got = await switched(uma, { 4: 'blue' }, at);
      for (const name of B.names)
        expect(got.get(name), `${name} ${at}`).toMatchObject({ role: 'self' });
      expect(idsOf(got, B.names).size).toBe(1);
      for (const name of parent)
        expect(got.get(name)).toMatchObject({ role: 'ancestor', cardId: A.card, row: 0 });
    }
  });

  describe('한 번만 본 부모의 첫 줄 바로 위에서 본인 줄을 잘못 읽었을 때', () => {
    /**
     * 줄 간격이 1이면 첫 프레임에서는 아래의 '아랫줄의 색이 한 번뿐이고…' 시험과 인식기가 받는 것이 똑같다(윗줄 1/3, 그 옆 0/3,
     * 아랫줄 1/1, 둘 다 같은 초상). 어느 쪽이 진짜 첫 줄인지 가를 수 없어, 부모를 본인에게 섞지 않도록 윗줄도 남긴다.
     * 아랫줄을 두 프레임째 보면 윗줄을 거둔다. 실제 화면은 사람 사이가 1.69줄이라 초상이 걸치지 않는다
     */
    const parent = A.names.slice(0, 2);
    const after = (apart: number, more: number) => {
      const names = [...B.names, ...parent];
      const uma: Uma = { ...B, names, parent: 6, parentCard: A.card, apart };
      return watch([
        ...times(2, { uma, misread: { 6: null, 7: null } }, { entered: true }),
        { uma, misread: { 4: 'blue', 7: null } },
        ...times(more, { uma, misread: { 7: null } }),
      ]);
    };
    it.each([
      ['줄 간격이 1이면, 부모를 두 프레임째 볼 때', 0, 1],
      ['실제 간격(1.69줄)이면, 첫 프레임부터', 0.69, 0],
    ])('%s 본인의 줄로 본다', async (_, apart, more) => {
      const got = await after(apart, more);
      for (const name of B.names) expect(got.get(name), name).toMatchObject({ role: 'self' });
      expect(idsOf(got, B.names).size).toBe(1);
      for (const name of parent)
        expect(got.get(name)).toMatchObject({ role: 'ancestor', cardId: A.card, row: 0 });
    });
  });

  describe('색이 갈린 부모의 첫 줄과 그 아래 줄이 같은 초상에 맞을 때', () => {
    const uma: Uma = {
      ...B,
      names: [...B.names, '도쿄 우준', '안자 기념'],
      parent: 4,
      parentCard: A.card,
    };
    const mine = uma.names.slice(4);
    const white = { 4: 'white', 5: 'white' } as const;
    const wrong = { ...white, 6: 'blue' } as const;
    const expectOneParent = (got: Map<string, FactorOwner>) => {
      for (const name of B.names.slice(0, 4)) expect(got.get(name)!.role).toBe('self');
      for (const [i, name] of mine.entries())
        expect(got.get(name), name).toMatchObject({ role: 'ancestor', row: Math.floor(i / 2) });
      expect(idsOf(got, mine).size).toBe(1);
    };
    const seen = (...misreads: Shot['misread'][]) =>
      watch(misreads.map((misread, i) => ({ uma, entered: !i, misread })));

    it('첫 줄의 색이 더 자주 나온 줄만 쓴다', async () => {
      expectOneParent(await seen(white, white, white, white, {}, {}, wrong, white));
    });

    it('두 열에서 모두 첫 줄의 색을 본 줄이, 먼저 찾은 한 열짜리 아랫줄을 이긴다', async () => {
      expectOneParent(await seen(wrong, {}, white));
      // 아랫줄을 본 횟수가 적어 그 비율이 더 커도 마찬가지다
      const late = { ...white, 6: null } as const;
      expectOneParent(await seen(late, late, late, { 6: null }, wrong, white, white));
    });

    it('여러 프레임에서 첫 줄의 색을 본 줄이, 한 프레임에서 두 칸을 잘못 읽은 아랫줄을 이긴다', async () => {
      const left = { 5: 'white' } as const;
      expectOneParent(await seen(white, white, left, left, { ...wrong, 7: 'red' }));
    });

    it('근거가 같으면 위쪽 줄이다: 초상은 첫 줄 아래로 걸친다', async () => {
      expectOneParent(await seen(wrong, { 5: 'white' }, white));
    });

    // 아랫줄은 한 번 본 색이 첫 줄의 색이라(1/1) 첫 줄로 남아도, 그 위의 진짜 첫 줄을 지우지 못한다
    const late = { ...white, 6: null } as const;
    const unread = { ...white, 6: null, 7: null } as const;
    const noRight = { 4: 'white', 5: null, 6: null } as const;
    it.each<[string, Shot['misread'][]]>([
      ['동률이어도', [late, late, late, { 6: null }, wrong, white]],
      ['한 번뿐이어도', [late, late, late, { 6: null }, wrong]],
      [
        '한 번뿐이고 첫 줄의 오른쪽을 못 읽었어도',
        [noRight, noRight, noRight, { 5: null, 6: null }, { ...wrong, 5: null }],
      ],
      [
        '한 번뿐이고 첫 줄의 오른쪽이 흰색이어도',
        [unread, unread, { 5: 'white', 6: 'blue', 7: null }],
      ],
      [
        '한 프레임의 두 칸뿐이어도',
        [unread, unread, { 6: null, 7: null }, { 6: null, 7: null }, { ...wrong, 7: 'red' }],
      ],
    ])('아랫줄의 색이 %s 진짜 첫 줄을 본인에게 섞지 않는다', async (_, misreads) => {
      const got = await seen(...misreads);
      for (const name of B.names.slice(0, 4)) expect(got.get(name)!.role).toBe('self');
      for (const name of mine.slice(0, 2))
        expect(got.get(name), name).toMatchObject({ role: 'ancestor', row: 0 });
    });
  });

  describe('한 줄뿐인 본인 다음의 부모는, 색이 갈려도 초상으로 가른다(간격 1.69줄)', () => {
    const white = { 2: 'white', 3: 'white' } as const;
    const weak = (id: string) => () => [{ id, count: 10 }];
    const near = { 2: -7, 3: -7 };
    it.each<[string, Shot['shift'], Uma['hits']?, Partial<Shot>?, Partial<Shot>?]>([
      ['제자리', {}],
      ['본인 쪽으로 어긋나 1.5줄 안이어도', near],
      ['본인의 카드를 추정으로만 알아도', near, weak(B.card)],
      [
        // 첫 프레임은 초록 띠도 가려, 본인인 줄 모르고 목록 안의 초상을 읽는다
        '위쪽 초상이 내내 가려 목록 안의 초상으로만 본인을 알아도',
        near,
        undefined,
        { covered: true },
        { panel: { x: 100, y: 361, width: 300, height: 38 }, shift: { 0: 2, 1: 2 } },
      ],
      ['처음부터 본인인 줄 알고 위쪽 초상만 가려도', near, undefined, { covered: true }],
      [
        '본인의 초상을 위쪽도 목록 안도 못 봐도',
        near,
        undefined,
        { covered: true, panel: { x: 40, y: 395, width: 60, height: 45 } },
      ],
      [
        '본인의 초상을 모르는 채 처음 색을 읽은 프레임만 크게 어긋나도',
        { 2: -12, 3: -12 },
        undefined,
        { covered: true },
      ],
      [
        // 내내 1.345줄 안이라 본인의 초상을 모르면 합친다. 첫 프레임에서만 본인의 초상이 목록 안에 다 보인다
        '위쪽이 가려도 목록 안의 본인 초상이 다르면, 더 가까워도',
        { 2: -12, 3: -12 },
        undefined,
        { covered: true, shift: { 2: -12, 3: -12 } },
        { shift: { 0: 2, 1: 2, 2: -12, 3: -12 } },
      ],
    ])('%s', async (_, shift, hits, every, first) => {
      const uma: Uma = { ...B, parent: 2, apart: 0.69, parentCard: A.card, hits };
      const got = await watch([
        ...times(3, { uma, misread: white, ...every }, { entered: true, ...first }),
        { uma, ...every, shift },
        ...times(5, { uma, misread: white, ...every }),
      ]);
      // 목록 안의 초상은 본인인 줄 알기 전에 읽었어도 본인의 카드로 내지 않는다
      const cardId = hits || every?.covered ? null : B.card;
      for (const name of B.names.slice(0, 2))
        expect(got.get(name), name).toMatchObject({ role: 'self', cardId });
      for (const [i, name] of B.names.slice(2).entries())
        expect(got.get(name), name).toMatchObject({
          role: 'ancestor',
          cardId: A.card,
          row: Math.floor(i / 2),
        });
    });
  });

  it('같은 칸을 한 프레임에 두 번 찾으면 먼저 것만 센다: 색을 센 적 없는 줄은 첫 줄이 아니다', async () => {
    const got = await watch([
      { uma: B, entered: true, misread: { 4: null }, twice: { 4: 'blue' } },
    ]);
    for (const name of B.names) expect(got.get(name), name).toMatchObject({ role: 'self' });
  });

  it('첫 줄 바로 아래의 잘못 읽은 줄은, 본인의 초상이 걸쳐 맞아도 떼지 않는다', async () => {
    const cases: [Uma['hits'], Partial<Shot>, Partial<Shot>?][] = [
      [undefined, {}],
      // 위쪽 초상으로는 같은 캐릭터의 다른 의상으로 추정했다
      [() => [{ id: '110502', count: 10 }], {}],
      // 추정은 다른 캐릭터일 수도 있다
      [() => [{ id: A.card, count: 10 }], {}],
      // 본인의 초상은 못 읽고, 한 줄 아래에서만 걸쳐 보인다
      [undefined, { covered: true }],
      [undefined, { covered: true, panel: { x: 40, y: 395, width: 60, height: 30 } }],
      // 본인의 첫 줄을 어긋난 자리에서 처음 봤다
      [undefined, { covered: true }, { shift: { 0: -12, 1: -12 } }],
      // 목록 안의 본인 초상을 첫 프레임에서 읽었다
      [undefined, { covered: true }, { shift: { 0: 2, 1: 2 } }],
    ];
    for (const [hits, every, first] of cases) {
      const shot: Shot = { uma: { ...B, hits }, ...every };
      const got = await watch([
        ...times(3, shot, { entered: true, ...first }),
        { ...shot, misread: { 2: 'blue' } },
        ...times(5, shot),
      ]);
      // 목록 안의 초상은 견주는 데만 쓰고 본인의 카드로 내지 않는다
      const cardId = hits || every.covered ? null : B.card;
      for (const name of B.names) expect(got.get(name)).toMatchObject({ role: 'self', cardId });
      expect(idsOf(got, B.names).size).toBe(1);
    }
  });
});
