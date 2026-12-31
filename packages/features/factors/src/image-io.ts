/**
 * 인식할 사진 자르기(메인 스레드). 사진은 기기 안에서만 다룬다.
 */
import type { FactorCrop } from '@uma/schema/factors';
import type { RgbaImage } from '@uma/vision';
import { readPixel, readRegion } from '@uma/workers/image-io';
import { ORIGINAL_FACTOR_CROP, isOriginalDetailScreen } from './recognize/pixels.ts';

/** 사진당 최대 화소(현행과 같음) */
export const MAX_PIXELS = 24_000_000;
/** 인식 폭(현행: 폭 1000, 최대 2배 확대, 높이 12000 이하) */
const RECOGNIZE_WIDTH = 1000;

function cropPixels(w: number, h: number, crop: FactorCrop) {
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
  return readRegion(src, r, w, h).image;
}

/** 1080×2340 원본 상세 화면이면 인자 목록 영역(자동 자르기) */
export function autoCrop(src: ImageBitmap): FactorCrop | null {
  const at = [Math.floor(src.width * 0.5), Math.floor(src.height * 0.14)] as const;
  return isOriginalDetailScreen(src.width, src.height, readPixel(src, ...at))
    ? { ...ORIGINAL_FACTOR_CROP }
    : null;
}
