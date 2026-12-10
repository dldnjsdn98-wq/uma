/**
 * 사진 읽기·자르기(메인 스레드, 캔버스). 사진은 기기 안에서만 다룬다.
 */
import type { FactorCrop } from '@uma/schema/factors';
import type { RgbaImage } from '@uma/vision';
import { ORIGINAL_FACTOR_CROP, isOriginalDetailScreen } from './recognize/pixels.ts';

/** 사진당 최대 화소(현행과 같음) */
export const MAX_PIXELS = 24_000_000;
/** 인식 폭(현행: 폭 1000, 최대 2배 확대, 높이 12000 이하) */
const RECOGNIZE_WIDTH = 1000;

function canvas(w: number, h: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
const ctx2d = (c: OffscreenCanvas | HTMLCanvasElement) =>
  c.getContext('2d', { willReadFrequently: true }) as
    OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

export function cropPixels(w: number, h: number, crop: FactorCrop) {
  return {
    x: Math.round((w * crop.left) / 100),
    y: Math.round((h * crop.top) / 100),
    width: Math.round((w * (100 - crop.left - crop.right)) / 100),
    height: Math.round((h * (100 - crop.top - crop.bottom)) / 100),
  };
}

/** 자르기 → 폭 1000 기준(최대 2배) → RGBA */
export function cropForRecognize(src: ImageBitmap, crop: FactorCrop): RgbaImage {
  const r = cropPixels(src.width, src.height, crop);
  if (r.width < 60 || r.height < 60) throw new Error('crop-too-small');
  const scale = Math.min(RECOGNIZE_WIDTH / r.width, 2, 12000 / r.height);
  const w = Math.round(r.width * scale);
  const h = Math.round(r.height * scale);
  const c = canvas(w, h);
  const g = ctx2d(c);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, r.x, r.y, r.width, r.height, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h);
  return { width: w, height: h, data: d.data };
}

/** 1080×2340 원본 상세 화면이면 인자 목록 영역(자동 자르기) */
export function autoCrop(src: ImageBitmap): FactorCrop | null {
  const c = canvas(1, 1);
  const g = ctx2d(c);
  g.drawImage(src, Math.floor(src.width * 0.5), Math.floor(src.height * 0.14), 1, 1, 0, 0, 1, 1);
  const p = g.getImageData(0, 0, 1, 1).data;
  return isOriginalDetailScreen(src.width, src.height, [p[0]!, p[1]!, p[2]!])
    ? { ...ORIGINAL_FACTOR_CROP }
    : null;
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
