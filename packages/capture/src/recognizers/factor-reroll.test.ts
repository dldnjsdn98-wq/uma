import { describe, expect, it } from 'vitest';
import type { FactorColor, RecognitionEvent, ScreenLayout } from '@uma/schema/capture';
import type { FactorCardHit, Rect } from '@uma/vision';
import type { AnalyzedFrame, FrameAnalyzerPort, RecognizerContext } from '../registry.ts';
import { factorRerollRecognizer, rerollRoundOf } from './factor-reroll.ts';

/** 줄 간격 120px(카드 폭 984), 목록 높이 1044: 실기기 치수 그대로 */
const PITCH = 120;
const area = { x: 0, y: 0, width: 1000, height: 2000 };
const list: Rect = { x: 8, y: 600, width: 984, height: 1044 };
const layout = {
  kind: 'factor-reroll',
  probes: [],
  regions: {
    title: [0.3, 0.2, 0.4, 0.04],
    pages: [0.3, 0.25, 0.4, 0.01],
    scrollbar: [0.996, 0.3, 0.004, 0.5],
  },
} as unknown as ScreenLayout;

type Row = { name: string; stars: 1 | 2 | 3; color: FactorColor };
/** 청·적·녹 뒤에 흰 인자가 이어지는 목록 */
const listOf = (blue: [string, 1 | 2 | 3], n: number, green = '고유기 하나'): Row[] => [
  { name: blue[0], stars: blue[1], color: 'blue' },
  { name: '중거리', stars: 2, color: 'red' },
  { name: green, stars: 1, color: 'green' },
  ...Array.from({ length: n - 3 }, (_, i): Row => ({
    name: `흰 인자 ${String.fromCodePoint(0xac00 + i * 588)}${i}`,
    stars: 2,
    color: 'white',
  })),
];
const dictionary = [
  '지능',
  '파워',
  '중거리',
  '고유기 하나',
  '고유기 둘째',
  ...listOf(['지능', 1], 23).map((r) => r.name),
];

const image = (width: number, height: number, at: (x: number, y: number) => readonly number[]) => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) data.set([...at(x, y), 255], (y * width + x) * 4);
  return { width, height, data };
};

interface Shot {
  title: string;
  /** 지금 쪽 / 쪽 수 */
  page: [number, number];
  rows: Row[];
  /** 맨 위에 온전히 보이는 줄 */
  top?: number;
  /** 스크롤 막대가 가리키는 줄. 빨리 내리는 중에는 목록과 어긋날 수 있다 */
  barTop?: number;
  at?: number;
  occlusions?: Rect[];
  /** 영문 학습 데이터를 못 받음 */
  noEnglish?: boolean;
}

function setup() {
  const r = factorRerollRecognizer();
  let shot: Shot;
  let text = '';
  let index = 0;
  let clock = 0;
  let clears = 0;
  const reads = new Map<number, number>();
  const analyzer = {
    async crop(_id: number, rect: Rect) {
      if (rect.y === 500)
        return image(200, 10, (x) => {
          const [now, count] = shot.page;
          const i = Math.floor(x / 20);
          const half = i === now ? 4 : 3;
          if (i >= count || Math.abs((x % 20) - 10) >= half) return [255, 255, 255];
          return i === now ? [160, 240, 34] : [112, 62, 28];
        });
      if (rect.y === 600 && rect.width < 10) {
        const rows = shot.rows.length;
        if (rows <= 8) return image(4, 1000, () => [255, 255, 255]);
        const size = list.height / (rows * PITCH);
        const range = rows * PITCH - (list.height - 28);
        const top = ((shot.barTop ?? shot.top ?? 0) * PITCH) / range;
        const from = Math.min(1, top) * (1 - size);
        return image(4, 1000, (_x, y) =>
          y / 1000 >= from && y / 1000 < from + size ? [122, 119, 136] : [208, 207, 212],
        );
      }
      if (rect.y === 400) {
        text = shot.title;
        // 제목마다 무늬가 다르다
        const p = 3 + ([...shot.title].reduce((s, c) => s + c.codePointAt(0)!, 0) % 7);
        return image(64, 16, (x) => (x % p < p / 2 ? [90, 50, 20] : [255, 255, 255]));
      }
      const range = Math.max(0, shot.rows.length * PITCH - (list.height - 28));
      const offset = Math.min((shot.top ?? 0) * PITCH, range);
      const rowAt = (y: number) => Math.floor((y - list.y - 9 + offset) / PITCH);
      // 목록 전체(3분의 1): 줄마다 이름 자리의 무늬가 다르다
      if (rect.height > 1000)
        return image(328, 348, (x, y) => {
          const n = rowAt(list.y + y * 3 + 1.5);
          const c = shot.rows[n]?.name ?? '';
          const h = [...c].reduce((s, ch) => (s * 31 + ch.codePointAt(0)!) % 99991, 7);
          return (h >> (Math.floor(x / 20) % 16)) & 1 ? [90, 50, 20] : [224, 224, 224];
        });
      // 줄 그림: 어느 줄에서 잘랐는지 첫 픽셀에 적는다
      return image(4, 4, () => [rowAt(rect.y + 48), 0, 0]);
    },
    async factorCards(): Promise<FactorCardHit[]> {
      const range = Math.max(0, shot.rows.length * PITCH - (list.height - 28));
      const offset = Math.min((shot.top ?? 0) * PITCH, range);
      return shot.rows.flatMap((row, i) => {
        const y = list.y + 9 + i * PITCH - offset;
        if (y < list.y || y + 96 > list.y + list.height) return [];
        return [
          {
            column: 0,
            name: { x: i, y, width: 700, height: 56 },
            band: { x: list.x, y, width: list.width, height: 96 },
            center: { x: 500, y: y + 48 },
            stars: row.stars,
            color: row.color,
            whiteText: false,
            background: [0, 0, 0],
          } satisfies FactorCardHit,
        ];
      });
    },
    async factorNames(_id: number, cards: { name: Rect }[]) {
      return cards.map((c) => ({ ...image(1, 1, () => [0, 0, 0]), row: c.name.x }));
    },
  } as unknown as FrameAnalyzerPort;
  const ctx = {
    analyzer,
    ocr: {
      recognize: async (img: { row?: number }, o?: { lang?: string }) => {
        if (o?.lang && shot.noEnglish) throw new Error('eng');
        if (img.row !== undefined) reads.set(img.row, (reads.get(img.row) ?? 0) + 1);
        const t = img.row === undefined ? text : shot.rows[img.row]!.name;
        return { text: t, lines: t ? [{ text: t, confidence: 90 }] : [] };
      },
    },
    signal: new AbortController().signal,
    options: { factorNames: dictionary, rerollClears: () => clears },
  } as unknown as RecognizerContext;
  const show = async (s: Shot, times = 1, entered = false) => {
    shot = s;
    const out: RecognitionEvent[] = [];
    for (let i = 0; i < times; i++) {
      clock = s.at ?? clock + 400;
      const info = {
        id: index,
        width: 1000,
        height: 2000,
        area,
        layout,
        list,
        occlusions: s.occlusions,
      };
      out.push(
        ...(await r.recognize(
          {
            index: index++,
            at: clock,
            info,
            kindChanged: index === 1 || (entered && i === 0),
          } as unknown as AnalyzedFrame,
          ctx,
        )),
      );
    }
    return out.flatMap((e) => (e.type === 'factor-reroll' ? [e] : []));
  };
  return Object.assign(show, { reads, clear: () => void clears++ });
}
const A = listOf(['지능', 1], 23);
const r4: Shot = { title: '재획득 인자 4', page: [0, 5], rows: A };
const r3: Shot = { title: '재획득 인자 3', page: [1, 5], rows: listOf(['파워', 2], 16) };

describe('재획득 회차 읽기(FAC-11)', () => {
  it('제목 글자 → 회차', () => {
    expect(rerollRoundOf('재획득 인자 4')).toBe(4);
    expect(rerollRoundOf('재획득 인자 12')).toBe(12);
    expect(rerollRoundOf('기존 인자')).toBe(0);
    for (const t of [null, '', '재획득 인자', '재획득 인자 A', '인자 4'])
      expect(rerollRoundOf(t)).toBeNull();
  });

  it('위에서 끝까지 이어서 본 회차만 다 읽음이고, 건너뛴 줄은 빈 번호로 남는다', async () => {
    const show = setup();
    expect(await show(r4)).toEqual([]);
    await show(r4, 2);
    const skipped = (await show({ ...r4, top: 15 }, 2)).at(-1)!;
    expect(skipped).toMatchObject({ round: 4, total: 23, complete: false });
    expect(skipped.rows.map((r) => r.index)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 15, 16, 17, 18, 19, 20, 21, 22,
    ]);
    const all = (await show({ ...r4, top: 7 }, 2)).at(-1)!;
    expect(all.complete).toBe(true);
    expect(all.rows.map((r) => r.name)).toEqual(A.map((r) => r.name));
    expect(all.rows.every((r) => r.sure)).toBe(true);
  });

  it('제목이 먼저 바뀐 프레임과, 바뀐 뒤 첫 프레임은 세지 않는다', async () => {
    const show = setup();
    await show(r4, 3);
    // 제목은 3인데 점과 목록은 아직 4
    expect(await show({ ...r4, title: r3.title }, 2)).toEqual([]);
    // 제목과 점은 3으로 바뀌었는데 목록은 아직 4
    expect(await show({ ...r3, rows: A })).toEqual([]);
    const got = await show(r3, 3);
    expect(got.at(-1)).toMatchObject({ set: 1, round: 3, total: 16 });
    expect(got.at(-1)!.rows[0]).toMatchObject({ name: '파워', stars: 2 });
  });

  it('회차를 끝내 모르면 null로 내고, 나중에 읽히면 같은 key로 채운다', async () => {
    const show = setup();
    expect(await show({ ...r4, title: '???' }, 3)).toEqual([]);
    const unknown = (await show({ ...r4, title: '???' }, 2)).at(-1)!;
    expect(unknown).toMatchObject({ round: null, page: { index: 0, count: 5 } });
    const known = (await show(r4, 3)).at(-1)!;
    expect(known).toMatchObject({ key: unknown.key, round: 4 });
  });

  it('같은 회차로 돌아왔을 때 목록이 같으면 이어서 읽고, 청 인자의 별이 다르면 새 묶음이다', async () => {
    const show = setup();
    await show(r4, 3);
    await show(r3, 3);
    const back = (await show({ ...r4, top: 7 }, 4)).at(-1)!;
    expect(back).toMatchObject({ set: 1, round: 4 });
    expect(back.rows).toHaveLength(15);

    await show(r3, 3);
    const other = await show({ ...r4, rows: listOf(['지능', 3], 23) }, 6);
    expect(other.length).toBeGreaterThan(0);
    expect(other.every((e) => e.set === 2 && e.key !== back.key)).toBe(true);
    expect(other.at(-1)!.rows).toHaveLength(8);
  });

  it('다른 화면에 다녀오면 바뀐 것이 없어도 확인한 뒤 한 번 다시 낸다', async () => {
    const show = setup();
    await show(r4, 8);
    expect(await show(r4, 3)).toEqual([]);
    const back = await show(r4, 4, true);
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ set: 1, round: 4 });
    expect(back[0]!.waiting).toBeUndefined();
  });

  it('다녀온 사이 다른 육성의 화면이 되었으면 앞의 것을 다시 내지 않고 새 묶음으로 낸다', async () => {
    const show = setup();
    await show(r4, 8);
    const other = await show({ ...r4, rows: listOf(['지능', 3], 23) }, 8, true);
    expect(other.length).toBeGreaterThan(0);
    expect(other.every((e) => e.set === 2)).toBe(true);
    expect(other.at(-1)!.rows[0]).toMatchObject({ name: '지능', stars: 3 });
  });

  it('앞서 읽은 줄이 하나도 안 보이는 자리로 돌아오면, 같은 목록인지 알 때까지 섞지 않는다', async () => {
    const show = setup();
    await show(r4, 3);
    await show(r3, 3);
    // 잠깐은 조용히 기다리고, 이어지면 기다리는 중이라고 한 번 알린다. 줄은 늘지 않는다
    expect(await show({ ...r4, top: 15 }, 3)).toEqual([]);
    const waiting = await show({ ...r4, top: 15 }, 4);
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toMatchObject({ set: 1, round: 4, waiting: true });
    expect(waiting[0]!.rows).toHaveLength(8);
    const back = (await show(r4, 2)).at(-1)!;
    expect(back.waiting).toBeUndefined();
    expect((await show({ ...r4, top: 15 }, 1)).at(-1)!.rows).toHaveLength(16);
  });

  it('다른 회차의 녹 인자가 다르거나, 쪽 수가 바뀌거나, 오래 뒤에 다시 나오면 새 묶음이다', async () => {
    const green = setup();
    await green(r4, 4);
    const g = await green({ ...r3, rows: listOf(['파워', 2], 16, '고유기 둘째') }, 8);
    expect(g.at(-1)).toMatchObject({ set: 2, round: 3 });

    const pages = setup();
    await pages(r4, 3);
    const fewer = await pages({ ...r3, title: '재획득 인자 2', page: [0, 3] }, 6);
    expect(fewer.at(-1)).toMatchObject({ set: 2, round: 2, page: { index: 0, count: 3 } });

    const later = setup();
    await later({ ...r4, at: 1000 }, 3);
    const l = await later({ ...r4, at: 1000 + 11 * 60_000 }, 4);
    expect(l.at(-1)).toMatchObject({ set: 2, round: 4 });
  });

  it('스크롤할 것이 없는 짧은 목록은 보이는 줄이 전부다', async () => {
    const show = setup();
    const e = (await show({ ...r4, rows: listOf(['지능', 1], 6) }, 3)).at(-1)!;
    expect(e).toMatchObject({ round: 4, total: 6, complete: true });
  });

  it('영문을 함께 읽을 수 없으면 한글로만 이어서 읽는다', async () => {
    const show = setup();
    const rows = A.map((r, i) => (i === 4 ? { ...r, name: 'NHK 마일' } : r));
    const e = (await show({ ...r4, rows, noEnglish: true }, 6)).at(-1)!;
    expect(e.rows[4]).toMatchObject({ name: 'NHK 마일', sure: false });
    expect(e.rows[3]!.sure).toBe(true);
    // 실패한 영문 읽기 뒤에도 한글 읽기가 이어진다
    expect(show.reads.get(4)).toBeGreaterThanOrEqual(3);
  });

  it('검토 목록을 비우면 읽은 것을 버리고 새 묶음으로 처음부터 낸다', async () => {
    const show = setup();
    const before = (await show(r4, 3)).at(-1)!;
    show.clear();
    const after = (await show(r4, 4)).at(-1)!;
    expect(after).toMatchObject({ set: 2, round: 4 });
    expect(after.key).not.toBe(before.key);
    expect(after.rows).toHaveLength(8);
  });

  describe('줄 번호가 밀린 프레임(D162)', () => {
    /** 줄 그림이 그 줄에서 잘린 것인지 */
    const thumbsFit = (e: { rows: { index: number; thumb?: { data: ArrayLike<number> } }[] }) =>
      e.rows.map((r) => [r.index, r.thumb?.data[0]]).filter(([i, from]) => i !== from);
    const names = (e: { rows: { index: number; name: string | null }[] }) =>
      e.rows.filter((r) => r.name !== A[r.index]!.name).map((r) => r.index);

    it('처음 본 프레임이 한 줄 밀렸어도, 멈춘 뒤에는 이름과 그림이 모두 제 줄의 것이다', async () => {
      const show = setup();
      await show(r4, 3);
      // 빨리 내려 겹치는 줄이 없다: 목록은 14줄인데 막대는 13줄
      await show({ ...r4, top: 14, barTop: 13 });
      const e = (await show({ ...r4, top: 15 }, 4)).at(-1)!;
      expect(names(e)).toEqual([]);
      expect(thumbsFit(e)).toEqual([]);
      expect(e.rows.filter((r) => r.index >= 15).every((r) => r.sure)).toBe(true);
    });

    it('여러 장이 이어서 밀렸어도 멈춘 프레임이 바로잡고, 안 보이게 된 줄은 못 본 줄로 돌린다', async () => {
      const show = setup();
      await show(r4, 3);
      await show({ ...r4, top: 11, barTop: 10 });
      await show({ ...r4, top: 12, barTop: 11 });
      await show({ ...r4, top: 13, barTop: 12 });
      const e = (await show({ ...r4, top: 15 }, 4)).at(-1)!;
      expect(names(e)).toEqual([]);
      expect(thumbsFit(e)).toEqual([]);
      expect(e.complete).toBe(false);
      const all = (await show({ ...r4, top: 8 }, 3)).at(-1)!;
      expect(all.complete).toBe(true);
      expect(thumbsFit(all)).toEqual([]);
    });

    it('이미 읽은 줄과 어긋난 프레임은 별도 세지 않는다', async () => {
      const show = setup();
      const rows = A.map((r, i) => ({ ...r, stars: ((i % 3) + 1) as 1 | 2 | 3 }));
      await show({ ...r4, rows }, 3);
      for (let i = 0; i < 6; i++)
        await show({ ...r4, rows, top: 2 + (i % 2), barTop: 1 + (i % 2) });
      const e = (await show({ ...r4, rows, top: 3 }, 3)).at(-1)!;
      expect(e.rows.map((r) => r.stars)).toEqual(rows.slice(0, 11).map((r) => r.stars));
      expect(names(e)).toEqual([]);
    });

    it('돌아온 회차에서 한 줄 밀린 것을 다른 육성으로 보지 않는다', async () => {
      const show = setup();
      await show(r4, 3);
      await show(r3, 3);
      await show({ ...r4, top: 2, barTop: 1 }, 4);
      const e = (await show({ ...r4, top: 3 }, 3)).at(-1)!;
      expect(e.set).toBe(1);
      expect(names(e)).toEqual([]);
    });
  });

  it('우리 버블이 스크롤 막대나 제목을 덮으면 읽지 않고, 줄만 덮으면 그 줄만 뺀다', async () => {
    const bar = setup();
    expect(
      await bar({ ...r4, occlusions: [{ x: 900, y: 900, width: 100, height: 100 }] }, 4),
    ).toEqual([]);
    const row = setup();
    const e = await row({ ...r4, occlusions: [{ x: 300, y: 740, width: 300, height: 60 }] }, 3);
    expect(e.at(-1)!.rows.map((r) => r.index)).toEqual([0, 2, 3, 4, 5, 6, 7]);
    expect(e.at(-1)!.complete).toBe(false);
  });
});
