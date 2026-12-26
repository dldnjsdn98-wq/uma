import { describe, expect, it, vi } from 'vitest';
import { OcrResetError, type OcrLang, type OcrLine, type RgbaImage } from '@uma/vision';
import { FactorEntry } from '@uma/schema/factors';
import type { ColumnPrep, PixelBackend } from './prepare.ts';
import { recognizeFactorImages } from './recognize.ts';

const img: RgbaImage = { width: 1, height: 1, data: new Uint8ClampedArray(4) };
const line = (text: string, confidence: number, y = 5): OcrLine => ({
  text,
  confidence,
  bbox: { x0: 0, x1: 1, y0: y, y1: y },
});
/** 이름 칸 하나짜리 카드 열 */
const card = {
  kind: 'card',
  cells: [{ stars: 2, color: null, row: 0, strip: img }],
  spans: [[0, 10]],
  stack: img,
} as unknown as ColumnPrep;
const pixels = (prep: ColumnPrep): PixelBackend => ({
  prepareColumn: async () => prep,
  goldStars: async () => [2],
});

/** 한국어 묶음 결과와 한영 결과를 정해 두고 이름과 부른 언어를 돌려준다 */
async function read(kor: OcrLine[], both: OcrLine[] | Error, prep: ColumnPrep = card) {
  const langs: (OcrLang | undefined)[] = [];
  const recognize = vi.fn(async (_i: unknown, o?: { lang?: OcrLang }) => {
    langs.push(o?.lang);
    if (o?.lang === 'kor') return { text: kor.map((l) => l.text).join(' '), lines: kor };
    if (both instanceof Error) throw both;
    return { text: both.map((l) => l.text).join(' '), lines: both };
  });
  const { rows } = await recognizeFactorImages([img], {
    columns: 1,
    ocr: { recognize, dispose: async () => undefined },
    pixels: pixels(prep),
  });
  return { name: rows[0]!.name, langs };
}

describe('신뢰도가 낮은 칸을 한국어·영어로 다시 읽기', () => {
  it('충분히 잘 읽었으면 다시 읽지 않는다', async () => {
    expect(await read([line('스피드', 80)], [])).toEqual({ name: '스피드', langs: ['kor'] });
  });
  it('더 나은 결과만 쓴다', async () => {
    expect((await read([line('노0우 브레이크', 40)], [line('Shadow Break', 90)])).name).toBe(
      'Shadow Break',
    );
    expect((await read([line('직선 주파', 72)], [line('직선 주과', 60)])).name).toBe('직선 주파');
  });
  it('이름 같지 않은 글자로는 바꾸지 않는다', async () => {
    expect((await read([line('직선 주파', 72)], [line('| =', 95)])).name).toBe('직선 주파');
  });
  it('한 칸의 여러 줄 가운데 하나라도 못 읽었으면 다시 읽는다', async () => {
    const r = await read([line('LAG', 30, 2), line('강심장', 90, 8)], [line("L'Arc・강심장", 85)]);
    expect(r.name).toBe("L'Arc・강심장");
  });
  it('신뢰도를 모르는 엔진(음수)이면 읽은 칸은 다시 읽지 않는다', async () => {
    expect((await read([line('스피드', -1)], [])).langs).toEqual(['kor']);
  });
  it('신뢰도를 모르면 적지 않는다: 저장 형식은 0~100만 받는다(D270)', async () => {
    const block = { kind: 'block', masked: img, height: 20 } as unknown as ColumnPrep;
    const rowsOf = async (prep: ColumnPrep, kor: OcrLine[]) =>
      (
        await recognizeFactorImages([img], {
          columns: 1,
          ocr: {
            recognize: async (_i, o) =>
              o?.psm === 6
                ? { text: '', lines: kor }
                : { text: '스피드', lines: [line('스피드', -1)] },
            dispose: async () => undefined,
          },
          pixels: pixels(prep),
        })
      ).rows;
    // 처음에 읽은 칸, 비어서 다시 읽은 칸, 1열 목록
    for (const rows of [
      await rowsOf(card, [line('스피드', -1)]),
      await rowsOf(card, []),
      await rowsOf(block, []),
    ]) {
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ name: '스피드', stars: 2 });
      expect(rows[0]!.confidence).toBeUndefined();
      expect(FactorEntry.safeParse({ ...rows[0], id: 'x' }).success).toBe(true);
    }
  });
  it('다른 작업의 취소로 끊기면 한 번 더 읽고, 또 끊겨도 다음 칸은 영어로 읽는다(D77)', async () => {
    const cell = { stars: 2, color: null, row: 0, strip: img };
    const two = {
      ...card,
      cells: [cell, { ...cell, row: 1 }],
      spans: [
        [0, 10],
        [11, 20],
      ],
    } as unknown as ColumnPrep;
    const run = async (resets: number) => {
      const langs: (OcrLang | undefined)[] = [];
      const { rows } = await recognizeFactorImages([img], {
        columns: 1,
        pixels: pixels(two),
        ocr: {
          recognize: async (_i, o) => {
            langs.push(o?.lang);
            const kor = [line('가나다', 40, 5), line('라마바', 40, 15)];
            if (o?.psm === 6) return { text: '', lines: kor };
            if (o?.lang === 'kor') return { text: '가나다', lines: [line('가나다', 40)] };
            if (resets-- > 0) throw new OcrResetError();
            return { text: 'Shadow Break', lines: [line('Shadow Break', 90)] };
          },
          dispose: async () => undefined,
        },
      });
      return { names: rows.map((r) => r.name), langs };
    };
    expect(await run(1)).toEqual({
      names: ['Shadow Break', 'Shadow Break'],
      langs: ['kor', 'kor+eng', 'kor+eng', 'kor+eng'],
    });
    expect(await run(2)).toEqual({
      names: ['가나다', 'Shadow Break'],
      langs: ['kor', 'kor+eng', 'kor+eng', 'kor', 'kor+eng'],
    });
  });
  it('영어 데이터를 못 불러오면 한국어 결과를 쓴다(카드·목록 모두)', async () => {
    expect((await read([line('스태미나', 70)], new Error('404'))).name).toBe('스태미나');
    const block = { kind: 'block', masked: img, height: 20 } as unknown as ColumnPrep;
    expect(await read([line('스피드', 80)], new Error('404'), block)).toEqual({
      name: '스피드',
      langs: ['kor+eng', 'kor'],
    });
  });
});
