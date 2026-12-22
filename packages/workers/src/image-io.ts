/**
 * 브라우저 이미지 읽기·자르기(메인 스레드, 캔버스). 가져오기·영수증·인자 화면이 함께 쓴다.
 * 이미지는 기기 안에서만 다루고 저장·전송하지 않는다. DOM이 없는 픽셀 계산은 @uma/vision에 있다.
 */
import type { Rect, RgbaImage } from '@uma/vision';

export type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;
export type AnyCanvas2d = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

/** 픽셀을 자주 읽는 용도의 캔버스(OffscreenCanvas가 없으면 canvas 요소) */
export function createCanvas2d(
  width: number,
  height: number,
): { canvas: AnyCanvas; ctx: AnyCanvas2d } {
  const canvas =
    typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(width, height)
      : Object.assign(document.createElement('canvas'), { width, height });
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as AnyCanvas2d | null;
  if (!ctx) throw new Error('캔버스를 만들 수 없습니다');
  return { canvas, ctx };
}

/** src의 rect 영역을 width × height로 그려 RGBA로 읽는다. canvas는 같은 그림을 더 쓸 때(썸네일 등) */
export function readRegion(
  src: ImageBitmap,
  rect: Rect,
  width: number,
  height: number,
): { image: RgbaImage; canvas: AnyCanvas } {
  const { canvas, ctx } = createCanvas2d(width, height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, rect.x, rect.y, rect.width, rect.height, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  return { image: { width, height, data }, canvas };
}

/** 한 점의 색 [r, g, b] */
export function readPixel(src: ImageBitmap, x: number, y: number): [number, number, number] {
  const { ctx } = createCanvas2d(1, 1);
  ctx.drawImage(src, x, y, 1, 1, 0, 0, 1, 1);
  const d = ctx.getImageData(0, 0, 1, 1).data;
  return [d[0]!, d[1]!, d[2]!];
}

/** 클립보드 붙여넣기에서 이미지 파일만 */
export function imagesFromClipboard(e: ClipboardEvent): File[] {
  const out: File[] = [];
  for (const item of e.clipboardData?.items ?? []) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const f = item.getAsFile();
      if (f) out.push(f);
    }
  }
  return out;
}
