/**
 * 사진 읽기·자르기(메인 스레드, 캔버스). 사진은 메모리에만 두고 저장·전송하지 않는다.
 */
import type { RgbaImage } from '@uma/vision';

export interface PhotoCrop {
  /** 위·아래 제외 비율(%) */
  top: number;
  bottom: number;
}

/** 대조에 넘기는 최대 폭(현행과 같음) */
export const MATCH_MAX_WIDTH = 1100;

export const clampCrop = (v: number): number =>
  Number.isFinite(v) ? Math.min(95, Math.max(0, Math.round(v))) : 0;

export const cropTooSmall = (c: PhotoCrop): boolean => c.top + c.bottom >= 95;

export async function decodeImage(blob: Blob): Promise<ImageBitmap> {
  return createImageBitmap(blob);
}

function canvas(w: number, h: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export interface PreparedPhoto {
  /** 자르고 줄인 RGBA(Worker로 소유권을 넘긴다) */
  image: RgbaImage;
  /** 같은 그림(썸네일용, 메인에 남김) */
  bitmap: ImageBitmap;
}

/** 자르기 → 폭 1100 이하로 축소 → RGBA */
export async function preparePhoto(src: ImageBitmap, crop: PhotoCrop): Promise<PreparedPhoto> {
  const sy = Math.round((src.height * crop.top) / 100);
  const sh = Math.round((src.height * (100 - crop.top - crop.bottom)) / 100);
  const scale = Math.min(1, MATCH_MAX_WIDTH / src.width);
  const w = Math.round(src.width * scale);
  const h = Math.max(1, Math.round(sh * scale));
  const c = canvas(w, h);
  const ctx = c.getContext('2d', { willReadFrequently: true }) as
    OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, sy, src.width, sh, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  const bitmap = await createImageBitmap(c);
  return { image: { width: w, height: h, data: data.data }, bitmap };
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
