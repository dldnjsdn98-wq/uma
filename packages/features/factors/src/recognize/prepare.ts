/**
 * 사진 인식의 픽셀 단계(순수). OCR 앞뒤의 무거운 반복(별 줄·이진화·금색 성분)을 여기 모아
 * 앱에서는 Worker(`pixels.worker.ts`)로, 테스트·검증 도구에서는 그대로 부른다.
 */
import { cropRgba, type RgbaImage } from '@uma/vision';
import type { FactorColor, FactorEntry } from '@uma/schema/factors';
import {
  countGoldStars,
  countStripStars,
  detectFactorColor,
  isSaturated,
  maskGold,
  namePixels,
  padScale,
  pixel,
  starBands,
} from './pixels.ts';

const GAP = 12;

/** 인식한 인자 한 줄(확인 전) */
export type RecognizedRow = Omit<FactorEntry, 'id'>;

export interface CardCell {
  /** 이진화·2배 확대한 이름 칸(한 줄 다시 읽기용) */
  strip: RgbaImage;
  stars: 1 | 2 | 3 | null;
  color: FactorColor | null;
  /** 열 안 카드 순서 */
  row: number;
  /** 이름 칸의 위치와 높이(열 좌표) */
  y: number;
  height: number;
}

export type ColumnPrep =
  /** 2열인데 별 줄이 없다(습득 스킬 화면 등) */
  | { kind: 'skip' }
  /** 카드 방식: 이름 칸을 세로로 쌓은 그림 + 칸별 세로 범위 */
  | { kind: 'card'; stack: RgbaImage; spans: [number, number][]; cells: CardCell[] }
  /** 블록 방식: 금색 별을 가린 열 */
  | { kind: 'block'; masked: RgbaImage; height: number };

/** 줄 아래 별 영역(열 좌표) */
export interface StarRegion {
  y: number;
  height: number;
}

/** 원본 사진에서 column번째 열 */
export function columnOf(src: RgbaImage, column: number, columns: 1 | 2): RgbaImage {
  const cw = Math.floor(src.width / columns);
  return cropRgba(src, { x: column * cw, y: 0, width: cw, height: src.height });
}

/** 이름 칸들을 흰 여백을 두고 세로로 쌓는다 */
export function stack(parts: readonly RgbaImage[]): {
  image: RgbaImage;
  spans: [number, number][];
} {
  const width = Math.max(...parts.map((p) => p.width));
  const height = parts.reduce((n, p) => n + p.height + GAP, GAP);
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const spans: [number, number][] = [];
  let y = GAP;
  for (const p of parts) {
    for (let row = 0; row < p.height; row++)
      data.set(p.data.subarray(row * p.width * 4, (row + 1) * p.width * 4), (y + row) * width * 4);
    spans.push([y, y + p.height]);
    y += p.height + GAP;
  }
  return { image: { width, height, data }, spans };
}

/** 쌓은 이름 칸 */
export function cardPrep(cells: CardCell[]): Extract<ColumnPrep, { kind: 'card' }> {
  if (!cells.length)
    return {
      kind: 'card',
      stack: { width: 1, height: 1, data: new Uint8ClampedArray(4).fill(255) },
      spans: [],
      cells,
    };
  const { image, spans } = stack(cells.map((c) => c.strip));
  return { kind: 'card', stack: image, spans, cells };
}

/**
 * 열 하나의 인식 준비: 카드 방식(2열·별 줄 3개 이상) / 블록 방식 / 건너뜀.
 * detail(계승 상세 화면의 목록만 자른 사진)이면 늘 카드 방식이고, 화면 위에서 잘린 이름은 읽지 않는다.
 */
export function prepareColumn(
  src: RgbaImage,
  column: number,
  columns: 1 | 2,
  detail = false,
): ColumnPrep {
  const col = columnOf(src, column, columns);
  const bands = starBands(col);
  if (columns === 2 && bands.length === 0) return { kind: 'skip' };
  if (columns === 1 || (bands.length < 3 && !detail))
    return { kind: 'block', masked: maskGold(col), height: col.height };
  const w = col.width;
  const cells: CardCell[] = [];
  bands.forEach((band, row) => {
    const full = Math.round(w * 0.13);
    const y = Math.max(0, band.top - full);
    const h = band.top - y - 3;
    if (h < (detail ? full * 0.7 : 8)) return;
    const x = Math.round(w * 0.12);
    const cw = Math.min(Math.round(w * 0.83), w - x);
    const bg = pixel(col, Math.round(w * 0.9), y + Math.floor(h / 2));
    const strip = padScale(
      namePixels(cropRgba(col, { x, y, width: cw, height: h }), isSaturated(bg)),
      2,
      10,
    );
    const top = Math.max(0, band.top - 3);
    const bottom = Math.min(col.height, band.bottom + 3);
    const stars = countStripStars(cropRgba(col, { x: 0, y: top, width: w, height: bottom - top }));
    cells.push({ strip, stars, color: detectFactorColor(bg), row, y, height: h });
  });
  return cardPrep(cells);
}

/** 블록 방식: 줄마다 아래 영역의 금색 별 수 */
export function goldStars(
  src: RgbaImage,
  column: number,
  columns: 1 | 2,
  regions: readonly StarRegion[],
): (1 | 2 | 3 | null)[] {
  const col = columnOf(src, column, columns);
  return regions.map((r) => {
    const y = Math.max(0, Math.min(col.height - 1, Math.floor(r.y)));
    const height = Math.max(1, Math.min(Math.ceil(r.height), col.height - y));
    return countGoldStars(cropRgba(col, { x: 0, y, width: col.width, height }));
  });
}

/** 픽셀 단계를 어디서 돌릴지(앱 = Worker, 테스트 = 그대로) */
export interface PixelBackend {
  prepareColumn(
    src: RgbaImage,
    column: number,
    columns: 1 | 2,
    detail?: boolean,
  ): Promise<ColumnPrep>;
  goldStars(
    src: RgbaImage,
    column: number,
    columns: 1 | 2,
    regions: readonly StarRegion[],
  ): Promise<(1 | 2 | 3 | null)[]>;
}

/** 같은 스레드에서 바로 계산 */
export const localPixels: PixelBackend = {
  prepareColumn: async (src, column, columns, detail) =>
    prepareColumn(src, column, columns, detail),
  goldStars: async (src, column, columns, regions) => goldStars(src, column, columns, regions),
};
