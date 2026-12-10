/**
 * 인자 화면 픽셀 분석(FAC-03, 현행 factor-recognition 규칙). 순수 함수, RGBA 버퍼만 다룬다.
 * - 별 줄(starBands): 카드 이름 아래 가운데의 금색 별 줄. 왼쪽 스킬 아이콘·넓은 금색 배경은 제외
 * - 별 수(countStripStars / countGoldStars): 금색 열 묶음 / 금색 연결 성분
 * - 이름 이진화(namePixels): 색 카드의 흰 글씨, 흰 카드의 갈색 글씨
 * - 카드 색(detectFactorColor): 청·적·녹 후보
 */
import type { FactorColor } from '@uma/schema/factors';
import type { RgbaImage } from '@uma/vision';

/** 별 줄 금색(현행 식) */
export const isStripGold = (r: number, g: number, b: number) =>
  r > 180 && g > 100 && r > g + 10 && r - b > 70 && g - b > 35;

/** 별 아이콘 금색(조금 넓은 식, 가리기·성분용) */
export const isIconGold = (r: number, g: number, b: number) =>
  r > 160 && g > 100 && r > b * 1.3 && g > b * 1.2 && r - g < 135;

export interface Band {
  top: number;
  bottom: number;
}

/** x 32~68% 구간에서 금색 픽셀 3개 이상인 행 묶음. 높이 max(5, 1.8%w) 이상, 14%w 미만 */
export function starBands(img: RgbaImage): Band[] {
  const { data, width, height } = img;
  const bands: Band[] = [];
  let start = -1;
  let last = -1;
  const x0 = Math.floor(width * 0.32);
  for (let y = 0; y < height; y++) {
    let n = 0;
    for (let x = x0; x < width * 0.68; x++) {
      const p = (y * width + x) * 4;
      if (isStripGold(data[p]!, data[p + 1]!, data[p + 2]!)) n++;
    }
    if (n >= 3) {
      if (start < 0) start = y;
      last = y;
    }
    if (start >= 0 && (y - last > 2 || y === height - 1)) {
      const h = last - start + 1;
      if (h >= Math.max(5, width * 0.018) && h < width * 0.14)
        bands.push({ top: start, bottom: last + 1 });
      start = -1;
    }
  }
  return bands;
}

/** 별 줄 띠에서 x 25~80% 금색 열 묶음 수(1~3). 조건 밖이면 null */
export function countStripStars(img: RgbaImage): 1 | 2 | 3 | null {
  const { data, width, height } = img;
  const runs: number[] = [];
  let start = -1;
  const end = Math.ceil(width * 0.8);
  for (let x = Math.floor(width * 0.25); x <= end; x++) {
    let n = 0;
    if (x < end)
      for (let y = 0; y < height; y++) {
        const p = (y * width + x) * 4;
        if (isStripGold(data[p]!, data[p + 1]!, data[p + 2]!)) n++;
      }
    if (n >= 2) {
      if (start < 0) start = x;
    } else if (start >= 0) {
      if (x - start >= 4) runs.push(x - start);
      start = -1;
    }
  }
  return runs.length >= 1 && runs.length <= 3 && runs.every((w) => w < width * 0.17)
    ? (runs.length as 1 | 2 | 3)
    : null;
}

/** 한 줄 영역의 금색 연결 성분(별 아이콘) 수 1~3. 크기·모양·정렬이 안 맞으면 null */
export function countGoldStars(img: RgbaImage): 1 | 2 | 3 | null {
  const { data, width, height } = img;
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++)
    mask[i] = isIconGold(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!) ? 1 : 0;
  const found: { y: number; h: number }[] = [];
  const stack: number[] = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    stack.push(i);
    mask[i] = 0;
    let count = 0;
    let x0 = width;
    let x1 = 0;
    let y0 = height;
    let y1 = 0;
    while (stack.length) {
      const n = stack.pop()!;
      const x = n % width;
      const y = (n - x) / width;
      count++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const near = [x > 0 ? n - 1 : -1, x + 1 < width ? n + 1 : -1, n - width, n + width];
      for (const k of near)
        if (k >= 0 && k < mask.length && mask[k]) {
          mask[k] = 0;
          stack.push(k);
        }
    }
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    if (
      w >= 6 &&
      h >= 6 &&
      w <= height * 1.1 &&
      h <= height * 0.9 &&
      w / h > 0.55 &&
      w / h < 1.8 &&
      count / (w * h) > 0.2
    )
      found.push({ y: y0, h });
  }
  if (found.length < 1 || found.length > 3) return null;
  const first = found[0]!;
  if (
    found.some(
      (c) => Math.abs(c.y - first.y) > first.h * 0.4 || Math.abs(c.h - first.h) > first.h * 0.4,
    )
  )
    return null;
  return found.length as 1 | 2 | 3;
}

/** 이름 글자만 검정, 나머지 흰색 */
export function namePixels(img: RgbaImage, whiteText: boolean): RgbaImage {
  const { data } = img;
  const out = new Uint8ClampedArray(data.length);
  for (let p = 0; p < data.length; p += 4) {
    const r = data[p]!;
    const g = data[p + 1]!;
    const b = data[p + 2]!;
    const ink = whiteText
      ? r > 225 && g > 225 && b > 225
      : r < 205 && g < 155 && b < 145 && r > g * 1.15;
    const v = ink ? 0 : 255;
    out[p] = out[p + 1] = out[p + 2] = v;
    out[p + 3] = 255;
  }
  return { width: img.width, height: img.height, data: out };
}

/** 금색 별 아이콘을 흰색으로 칠한다(블록 OCR이 별을 글자로 읽지 않게) */
export function maskGold(img: RgbaImage): RgbaImage {
  const out = new Uint8ClampedArray(img.data);
  for (let p = 0; p < out.length; p += 4)
    if (isIconGold(out[p]!, out[p + 1]!, out[p + 2]!)) out[p] = out[p + 1] = out[p + 2] = 255;
  return { width: img.width, height: img.height, data: out };
}

export function pixel(img: RgbaImage, x: number, y: number): [number, number, number] {
  const p =
    (Math.min(img.height - 1, Math.max(0, y)) * img.width +
      Math.min(img.width - 1, Math.max(0, x))) *
    4;
  return [img.data[p]!, img.data[p + 1]!, img.data[p + 2]!];
}

/** 카드 바탕색 → 분류 후보 */
export function detectFactorColor([r, g, b]: readonly [
  number,
  number,
  number,
]): FactorColor | null {
  if (b > r + 25 && g > r + 10) return 'stat';
  if (r > g + 25 && b > g + 5) return 'aptitude';
  if (g > r + 10 && g > b + 35) return 'unique';
  return null;
}

/** 채도가 높은 바탕(청·적·녹 카드)이면 흰 글씨 */
export const isSaturated = ([r, g, b]: readonly number[]) =>
  Math.max(r!, g!, b!) - Math.min(r!, g!, b!) > 65;

/** 1080×2340 원본 상세 화면의 인자 목록 영역(%) */
export const ORIGINAL_FACTOR_CROP = {
  top: (1080 / 2340) * 100,
  bottom: (465 / 2340) * 100,
  left: (195 / 1080) * 100,
  right: (65 / 1080) * 100,
};

/** 원본 상세 화면인지: 비율 2340/1080(±0.03)이고 (0.5w, 0.14h)가 초록 머리띠 */
export function isOriginalDetailScreen(
  width: number,
  height: number,
  color: readonly [number, number, number],
) {
  return (
    Math.abs(height / width - 2340 / 1080) < 0.03 &&
    color[1] > color[0] * 1.15 &&
    color[1] > color[2] * 1.5
  );
}

/** 흰 바탕 위에 이미지를 scale배로 키워 pad만큼 여백을 둔다(최근접) */
export function padScale(img: RgbaImage, scale: number, pad: number): RgbaImage {
  const w = img.width * scale + pad * 2;
  const h = img.height * scale + pad * 2;
  const out = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < img.height * scale; y++)
    for (let x = 0; x < img.width * scale; x++) {
      const s = ((Math.floor(y / scale) * img.width + Math.floor(x / scale)) * 4) | 0;
      const d = ((y + pad) * w + x + pad) * 4;
      out[d] = img.data[s]!;
      out[d + 1] = img.data[s + 1]!;
      out[d + 2] = img.data[s + 2]!;
    }
  return { width: w, height: h, data: out };
}
