/**
 * 사진 읽기·자르기(메인 스레드, 캔버스). 사진은 메모리에만 두고 저장·전송하지 않는다.
 */
import { photoMatchPlan, type MatchParams, type RgbaImage } from '@uma/vision';
import { readRegion } from '@uma/workers/image-io';

export interface PhotoCrop {
  /** 위·아래 제외 비율(%) */
  top: number;
  bottom: number;
}

export const clampCrop = (v: number): number =>
  Number.isFinite(v) ? Math.min(95, Math.max(0, Math.round(v))) : 0;

export const cropTooSmall = (c: PhotoCrop): boolean => c.top + c.bottom >= 95;

export async function decodeImage(blob: Blob): Promise<ImageBitmap> {
  return createImageBitmap(blob);
}

export interface PreparedPhoto {
  /** 자르고 줄인 RGBA(Worker로 소유권을 넘긴다) */
  image: RgbaImage;
  /** 같은 그림(썸네일용, 메인에 남김) */
  bitmap: ImageBitmap;
  /** 대조 파라미터: 키운 폭은 줄이지 않고, 묶음 거리는 원본 기준(35px)을 유지 */
  params: Partial<MatchParams>;
  /** 이 이미지 좌표의 게임 열 폭(미해방 띠 찾기) */
  gameWidth: number;
}

/** 자르기 → 대조 배율(photoMatchScale)로 크기 조정 → RGBA. 배율 계산은 자르기 전 크기로 */
export async function preparePhoto(src: ImageBitmap, crop: PhotoCrop): Promise<PreparedPhoto> {
  const sy = Math.round((src.height * crop.top) / 100);
  const sh = Math.round((src.height * (100 - crop.top - crop.bottom)) / 100);
  const plan = photoMatchPlan(src.width, src.height);
  const scale = plan.scale;
  const w = Math.round(src.width * scale);
  const h = Math.max(1, Math.round(sh * scale));
  const { image, canvas } = readRegion(src, { x: 0, y: sy, width: src.width, height: sh }, w, h);
  const bitmap = await createImageBitmap(canvas);
  return {
    image,
    bitmap,
    params: plan.params,
    gameWidth: plan.gameWidth,
  };
}
