import { describe, expect, it } from 'vitest';
import type { OcrEngine, RgbaImage } from '@uma/vision';
import { goldStars, localPixels, prepareColumn, type PixelBackend } from './prepare.ts';
import { recognizeFactorImages } from './recognize.ts';

type Rgb = [number, number, number];
const GOLD: Rgb = [255, 190, 40];
const GRAY: Rgb = [200, 200, 200];

function canvas(w: number, h: number): RgbaImage {
  return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(255) };
}
function rect(img: RgbaImage, x: number, y: number, w: number, h: number, c: Rgb) {
  for (let yy = y; yy < y + h; yy++)
    for (let xx = x; xx < x + w; xx++) {
      const p = (yy * img.width + xx) * 4;
      img.data[p] = c[0];
      img.data[p + 1] = c[1];
      img.data[p + 2] = c[2];
    }
}

/** 2열 카드 화면(글자 없이 바탕·별만): 열 폭 500, 카드 높이 110 */
function cards(entries: { color: Rgb; stars: number }[]): RgbaImage {
  const rows = Math.ceil(entries.length / 2);
  const img = canvas(1000, 20 + rows * 124);
  entries.forEach((e, i) => {
    const x0 = (i % 2) * 500;
    const y0 = 20 + Math.floor(i / 2) * 124;
    rect(img, x0 + 20, y0, 460, 110, e.color);
    for (let s = 0; s < 3; s++)
      rect(img, x0 + 220 + s * 28, y0 + 68, 16, 18, s < e.stars ? GOLD : GRAY);
  });
  return img;
}

const BLUE: Rgb = [70, 130, 230];
const RED: Rgb = [230, 90, 110];
const GREEN: Rgb = [70, 180, 60];
const WHITE: Rgb = [245, 245, 240];

describe('픽셀 단계(Worker에서 도는 부분)', () => {
  it('2열 카드: 별 줄로 칸을 나누고 별 수·카드 색을 읽는다', () => {
    const img = cards([
      { color: BLUE, stars: 3 },
      { color: RED, stars: 2 },
      { color: GREEN, stars: 1 },
      { color: WHITE, stars: 2 },
      { color: BLUE, stars: 1 },
      { color: RED, stars: 3 },
    ]);
    const left = prepareColumn(img, 0, 2);
    const right = prepareColumn(img, 1, 2);
    expect(left.kind).toBe('card');
    if (left.kind !== 'card' || right.kind !== 'card') return;
    expect(left.cells.map((c) => [c.stars, c.color])).toEqual([
      [3, 'stat'],
      [1, 'unique'],
      [1, 'stat'],
    ]);
    expect(right.cells.map((c) => [c.stars, c.color])).toEqual([
      [2, 'aptitude'],
      [2, null],
      [3, 'aptitude'],
    ]);
    // 이름 칸 3개를 쌓은 그림과 칸별 범위
    expect(left.spans).toHaveLength(3);
    expect(left.stack.height).toBeGreaterThan(left.spans[2]![1]);
  });

  it('별 줄이 없으면 건너뛰고, 1열은 블록 방식(금색을 가림)', () => {
    const blank = canvas(1000, 400);
    expect(prepareColumn(blank, 0, 2).kind).toBe('skip');
    const one = canvas(600, 200);
    rect(one, 40, 60, 26, 26, GOLD);
    rect(one, 80, 60, 26, 26, GOLD);
    const prep = prepareColumn(one, 0, 1);
    expect(prep.kind).toBe('block');
    if (prep.kind !== 'block') return;
    // 가린 그림에는 금색이 남지 않는다
    const p = (70 * 600 + 50) * 4;
    expect([prep.masked.data[p], prep.masked.data[p + 1], prep.masked.data[p + 2]]).toEqual([
      255, 255, 255,
    ]);
    expect(goldStars(one, 0, 1, [{ y: 50, height: 60 }])).toEqual([2]);
  });

  it('인식은 픽셀 단계를 주입한 곳(Worker 대역)으로 부른다', async () => {
    const calls: string[] = [];
    const spy: PixelBackend = {
      prepareColumn: (...a) => (calls.push('prepare'), localPixels.prepareColumn(...a)),
      goldStars: (...a) => (calls.push('gold'), localPixels.goldStars(...a)),
    };
    const ocr: OcrEngine = {
      recognize: async () => ({ text: '', lines: [] }),
      dispose: async () => undefined,
    };
    const img = cards([
      { color: BLUE, stars: 3 },
      { color: RED, stars: 2 },
      { color: GREEN, stars: 1 },
      { color: WHITE, stars: 2 },
      { color: BLUE, stars: 1 },
      { color: RED, stars: 3 },
    ]);
    const r = await recognizeFactorImages([img], { columns: 2, ocr, pixels: spy });
    expect(calls).toEqual(['prepare', 'prepare']);
    expect(r.rows.map((x) => x.stars)).toEqual([3, 2, 1, 2, 1, 3]);
    expect(r.rows[0]).toMatchObject({
      name: '이름 미인식',
      colorCategory: 'stat',
      starMethod: 'strip',
    });
  });
});
