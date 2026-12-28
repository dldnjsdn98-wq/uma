/**
 * 인자 목록 화면에서 카드 찾기(CAP-05, 현행 FAC-03 카드 단위 규칙을 다시 작성).
 * - 열마다 가운데(32~68%) 금색 별 줄(band)을 찾고, 그 위를 이름 영역으로 본다.
 * - 이름 배경색으로 청·적·녹·흰 분류 후보와 글자색(흰 글씨 여부)을 정한다.
 * - 별 수는 band 안 금색 덩어리(열 방향 run) 개수(1~3, 벗어나면 null).
 * 글자 읽기(OCR)는 하지 않는다. OCR용 이진화 그림은 binarizeFactorName으로 만든다.
 */
import type { FactorColor } from '@uma/schema/capture';
import { cropRgba, resampleRegion, type Rect, type RgbaImage } from './image.ts';

/** 현행 금색 판정 */
export const isGold = (r: number, g: number, b: number): boolean =>
  r > 180 && g > 100 && r > g + 10 && r - b > 70 && g - b > 35;

export interface StarBand {
  top: number;
  bottom: number;
}

export interface FactorCardHit {
  column: number;
  /** 카드 이름 영역(입력 이미지 좌표) */
  name: Rect;
  /** 별 줄 */
  band: Rect;
  /** 카드 중심(추적용) */
  center: { x: number; y: number };
  stars: 1 | 2 | 3 | null;
  color: FactorColor | null;
  /** 채도 높은 배경(청·적·녹) 위 흰 글씨 */
  whiteText: boolean;
  /** 흰 글씨로 볼 최소 밝기(채널별). 없으면 바탕색을 기준으로 농도를 잰다 */
  whiteMin?: number;
  /** 이름 영역 배경 평균색 */
  background: [number, number, number];
}

/** 열 하나에서 별 줄 찾기 */
export function findStarBands(img: RgbaImage, col: Rect): StarBand[] {
  const x0 = Math.round(col.x + col.width * 0.32);
  const x1 = Math.round(col.x + col.width * 0.68);
  const minH = Math.max(5, col.width * 0.018);
  const maxH = col.width * 0.14;
  const bands: StarBand[] = [];
  let start = -1;
  let last = -1;
  const d = img.data;
  const close = () => {
    if (start >= 0) {
      const h = last - start + 1;
      if (h >= minH && h < maxH) bands.push({ top: start, bottom: last });
    }
    start = -1;
  };
  for (let y = col.y; y < col.y + col.height; y++) {
    let n = 0;
    for (let x = x0; x < x1; x++) {
      const o = (y * img.width + x) * 4;
      if (isGold(d[o]!, d[o + 1]!, d[o + 2]!)) n++;
    }
    if (n >= 3) {
      if (start < 0) start = y;
      last = y;
    } else if (start >= 0 && y - last > 2) close();
  }
  close();
  return bands;
}

/** band 안 금색 run 개수(1~3이 아니면 null) */
export function countStars(img: RgbaImage, col: Rect, band: StarBand): 1 | 2 | 3 | null {
  const x0 = Math.round(col.x + col.width * 0.25);
  const x1 = Math.round(col.x + col.width * 0.8);
  const y0 = Math.max(0, band.top - 3);
  const y1 = Math.min(img.height - 1, band.bottom + 3);
  const d = img.data;
  const runs: number[] = [];
  let run = 0;
  for (let x = x0; x <= x1; x++) {
    let n = 0;
    for (let y = y0; y <= y1; y++) {
      const o = (y * img.width + x) * 4;
      if (isGold(d[o]!, d[o + 1]!, d[o + 2]!)) n++;
    }
    if (n >= 2) run++;
    else {
      if (run) runs.push(run);
      run = 0;
    }
  }
  if (run) runs.push(run);
  const real = runs.filter((w) => w >= 4);
  if (real.length < 1 || real.length > 3) return null;
  if (real.some((w) => w >= col.width * 0.17)) return null;
  return real.length as 1 | 2 | 3;
}

/** 현행 색 분류 규칙 */
export function factorColor([r, g, b]: readonly number[]): FactorColor {
  if (b! > r! + 25 && g! > r! + 10) return 'blue';
  if (r! > g! + 25 && b! > g! + 5) return 'red';
  if (g! > r! + 10 && g! > b! + 35) return 'green';
  return 'white';
}

function meanColor(img: RgbaImage, x: number, y: number, r: number): [number, number, number] {
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let n = 0;
  for (let yy = Math.max(0, y - r); yy <= Math.min(img.height - 1, y + r); yy++)
    for (let xx = Math.max(0, x - r); xx <= Math.min(img.width - 1, x + r); xx++) {
      const o = (yy * img.width + xx) * 4;
      sr += img.data[o]!;
      sg += img.data[o + 1]!;
      sb += img.data[o + 2]!;
      n++;
    }
  return n ? [sr / n, sg / n, sb / n] : [0, 0, 0];
}

/**
 * 목록 영역(list)을 columns열로 나눠 인자 카드를 찾는다.
 * 이름 영역이 목록 위로 잘린 카드(높이 8px 미만)는 건너뛴다.
 */
export function findFactorCards(img: RgbaImage, list: Rect, columns = 2): FactorCardHit[] {
  const out: FactorCardHit[] = [];
  const colW = list.width / columns;
  for (let c = 0; c < columns; c++) {
    const col: Rect = {
      x: Math.round(list.x + c * colW),
      y: list.y,
      width: Math.round(colW),
      height: list.height,
    };
    for (const band of findStarBands(img, col)) {
      const nameTop = Math.round(band.top - col.width * 0.13);
      const nameBottom = band.top - 3;
      if (nameTop < list.y || nameBottom - nameTop < 8) continue;
      const name: Rect = {
        x: Math.round(col.x + col.width * 0.12),
        y: nameTop,
        width: Math.round(col.width * 0.83),
        height: nameBottom - nameTop,
      };
      // 배경색: 이름 영역 오른쪽 끝(글자가 없는 곳)
      const bg = meanColor(
        img,
        Math.round(col.x + col.width * 0.9),
        Math.round((nameTop + nameBottom) / 2),
        2,
      );
      const whiteText = Math.max(...bg) - Math.min(...bg) > 65;
      out.push({
        column: c,
        name,
        band: { x: col.x, y: band.top, width: col.width, height: band.bottom - band.top + 1 },
        center: { x: col.x + col.width / 2, y: (nameTop + band.bottom) / 2 },
        stars: countStars(img, col, band),
        color: factorColor(bg),
        whiteText,
        background: bg,
      });
    }
  }
  return out.sort((a, b) => a.center.y - b.center.y || a.column - b.column);
}

/**
 * 흰 글씨의 농도: 가장 어두운 채널이 바탕과 흰색 사이의 어디쯤인지로 재고, 이 범위를 옅은 회색~검정으로 편다. 바탕의 가장
 * 어두운 채널은 색마다 다르고(청 100, 적 155, 녹 80), 띠의 오른쪽으로 갈수록 밝아진다
 */
const WHITE_INK = [0.25, 0.75] as const;

/**
 * OCR용 이름 그림: 글자 픽셀을 검정, 나머지를 흰색으로 바꾸고 scale배(기본 2) 확대 + 여백 10px.
 * - 흰 글씨(채도 높은 배경): 바탕색을 기준으로 잰 농도(가장자리는 회색). 정해 둔 흰색으로 자르면 획이 1~2px인 720 폭에서
 *   글자가 통째로 사라진다(D369b). whiteMin을 주면 r,g,b > whiteMin → 잉크
 * - 그 밖(흰·회색 카드의 갈색 글씨): r<205, g<155, b<145, r>1.15g → 잉크
 */
export function binarizeFactorName(
  img: RgbaImage,
  name: Rect,
  card: Pick<FactorCardHit, 'whiteText' | 'whiteMin' | 'background'>,
  scale = 2,
): RgbaImage {
  const { whiteText, whiteMin } = card;
  const paper = Math.min(...card.background);
  const white = (lo: number) => {
    if (whiteMin !== undefined) return lo > whiteMin ? 1 : 0;
    const [from, to] = WHITE_INK;
    return Math.min(1, Math.max(0, ((lo - paper) / Math.max(1, 255 - paper) - from) / (to - from)));
  };
  const crop = cropRgba(img, name);
  const w = Math.round(crop.width * scale);
  const h = Math.round(crop.height * scale);
  const big = resampleRegion(crop, 4, { x: 0, y: 0, width: crop.width, height: crop.height }, w, h);
  const pad = 10;
  const W = w + pad * 2;
  const H = h + pad * 2;
  const out = new Uint8ClampedArray(W * H * 4).fill(255);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = big[i]!;
      const g = big[i + 1]!;
      const b = big[i + 2]!;
      const ink = whiteText
        ? white(Math.min(r, g, b))
        : Number(r < 205 && g < 155 && b < 145 && r > g * 1.15);
      const o = ((y + pad) * W + x + pad) * 4;
      out[o] = out[o + 1] = out[o + 2] = 255 * (1 - ink);
    }
  return { width: W, height: H, data: out };
}
