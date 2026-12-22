/**
 * 이미지 버퍼 타입과 순수 픽셀 유틸. DOM·캔버스 없이 동작한다(Worker·Node·테스트 공용).
 */

/** RGBA 8비트(ImageData와 같은 모양) */
export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
}

/** 회색조 8비트 */
export interface GrayImage {
  width: number;
  height: number;
  data: Uint8Array;
}

/** 픽셀 사각형(정수) */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 자르기 비율(%) — 위·아래·왼쪽·오른쪽에서 잘라 낼 몫 */
export interface CropPercent {
  top: number;
  bottom: number;
  left?: number;
  right?: number;
}

/**
 * 자르기 비율(%)을 픽셀 사각형으로 바꾼다. 위·왼쪽 경계와 아래·오른쪽 경계를 각각 반올림하고 크기는 뺀 값이라
 * 이미지 밖으로 넘지 않는다(예: 높이 2340, 위 12.5%·아래 0% → y 293, 높이 2047).
 */
export function cropRect(width: number, height: number, crop: CropPercent): Rect {
  const left = crop.left ?? 0;
  const right = crop.right ?? 0;
  const x0 = Math.round((width * left) / 100);
  const x1 = Math.round((width * (100 - right)) / 100);
  const y0 = Math.round((height * crop.top) / 100);
  const y1 = Math.round((height * (100 - crop.bottom)) / 100);
  return { x: x0, y: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0) };
}

/** BT.601 회색조(현행 영수증 샘플과 같은 가중치) */
export function toGray(img: RgbaImage): GrayImage {
  const n = img.width * img.height;
  const out = new Uint8Array(n);
  const d = img.data;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    out[i] = Math.round(d[o]! * 0.299 + d[o + 1]! * 0.587 + d[o + 2]! * 0.114);
  }
  return { width: img.width, height: img.height, data: out };
}

/** RGBA에서 사각형을 잘라 새 버퍼로 */
export function cropRgba(img: RgbaImage, r: Rect): RgbaImage {
  const out = new Uint8ClampedArray(r.width * r.height * 4);
  for (let y = 0; y < r.height; y++) {
    const from = ((r.y + y) * img.width + r.x) * 4;
    out.set(img.data.subarray(from, from + r.width * 4), y * r.width * 4);
  }
  return { width: r.width, height: r.height, data: out };
}

/**
 * 사각형 영역을 (outW × outH)로 리샘플한다. 축소는 면적 평균, 확대는 쌍선형.
 * channels: 1(회색조) 또는 4(RGBA).
 */
export function resampleRegion(
  src: { width: number; data: ArrayLike<number> },
  channels: 1 | 4,
  r: Rect,
  outW: number,
  outH: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(outW * outH * channels);
  const sx = r.width / outW;
  const sy = r.height / outH;
  const d = src.data;
  const sw = src.width;
  if (sx <= 1 && sy <= 1) {
    // 확대 또는 같은 크기: 쌍선형(같은 크기면 정확히 복사)
    for (let y = 0; y < outH; y++) {
      const fy = Math.max(0, Math.min(r.height - 1, (y + 0.5) * sy - 0.5));
      const y0 = Math.floor(fy);
      const y1 = Math.min(r.height - 1, y0 + 1);
      const ty = fy - y0;
      for (let x = 0; x < outW; x++) {
        const fx = Math.max(0, Math.min(r.width - 1, (x + 0.5) * sx - 0.5));
        const x0 = Math.floor(fx);
        const x1 = Math.min(r.width - 1, x0 + 1);
        const tx = fx - x0;
        for (let c = 0; c < channels; c++) {
          const p00 = d[((r.y + y0) * sw + r.x + x0) * channels + c]!;
          const p01 = d[((r.y + y0) * sw + r.x + x1) * channels + c]!;
          const p10 = d[((r.y + y1) * sw + r.x + x0) * channels + c]!;
          const p11 = d[((r.y + y1) * sw + r.x + x1) * channels + c]!;
          const top = p00 + (p01 - p00) * tx;
          const bot = p10 + (p11 - p10) * tx;
          out[(y * outW + x) * channels + c] = Math.round(top + (bot - top) * ty);
        }
      }
    }
    return out;
  }
  // 축소: 면적 평균(소수 경계는 가중치로 나눈다)
  const acc = new Float64Array(channels);
  for (let y = 0; y < outH; y++) {
    const fy0 = y * sy;
    const fy1 = Math.min(r.height, fy0 + sy);
    for (let x = 0; x < outW; x++) {
      const fx0 = x * sx;
      const fx1 = Math.min(r.width, fx0 + sx);
      acc.fill(0);
      let wsum = 0;
      for (let yy = Math.floor(fy0); yy < Math.ceil(fy1); yy++) {
        const wy = Math.min(yy + 1, fy1) - Math.max(yy, fy0);
        if (wy <= 0) continue;
        const row = (r.y + yy) * sw + r.x;
        for (let xx = Math.floor(fx0); xx < Math.ceil(fx1); xx++) {
          const wx = Math.min(xx + 1, fx1) - Math.max(xx, fx0);
          if (wx <= 0) continue;
          const w = wx * wy;
          const o = (row + xx) * channels;
          for (let c = 0; c < channels; c++) acc[c]! += d[o + c]! * w;
          wsum += w;
        }
      }
      const o = (y * outW + x) * channels;
      for (let c = 0; c < channels; c++) out[o + c] = Math.round(acc[c]! / wsum);
    }
  }
  return out;
}

/** RGBA 이미지 크기 바꾸기 */
export function resizeRgba(img: RgbaImage, width: number, height: number): RgbaImage {
  if (width === img.width && height === img.height) return img;
  const rect = { x: 0, y: 0, width: img.width, height: img.height };
  return { width, height, data: resampleRegion(img, 4, rect, width, height) };
}

/** 사진 대조: 세로 화면은 이 폭까지만 줄인다(현행 1100) */
export const PHOTO_MAX_WIDTH = 1100;
/** 사진 대조: 넓은 화면의 게임 열을 이 폭으로 키운다(T04 실시간 인식의 MIN_GAME_WIDTH와 같은 기준) */
export const PHOTO_GAME_WIDTH = 1000;
export const PHOTO_MAX_UPSCALE = 3;

/**
 * 대조 배율. 넓은 화면(폴드 펼침 1080×1200, PC 가로 캡처 등)은 게임이 높이 기준 9:16 열로 그려져
 * 카드가 작다(폴드 펼침 원본에서 약 105px). 400px 템플릿의 ORB 피라미드(400 → 약 112px)와 겹치는 단계가
 * 거의 없어 놓친다. 게임 열 폭 = min(폭, 높이×9/16)이 1000px보다 좁으면 그만큼 키운다(최대 3배).
 * 세로 화면(게임 열 = 사진 폭)은 예전처럼 폭 1100 이하로만 줄인다. 자르기 전 사진 크기로 정한다.
 */
export function photoMatchScale(width: number, height: number): number {
  const game = Math.min(width, (height * 9) / 16);
  const up = PHOTO_GAME_WIDTH / game;
  if (up > 1.05) return Math.min(PHOTO_MAX_UPSCALE, up);
  return Math.min(1, PHOTO_MAX_WIDTH / width);
}
