/** 이미지 해석기(브라우저 기본 구현, 테스트에서는 주입). */
export interface ImageCodec {
  /** 크기를 읽고 썸네일을 만든다. 이미지가 아니면 예외. */
  analyze(blob: Blob, thumb: ThumbSpec): Promise<{ width: number; height: number; thumb: Blob }>;
}

/** 썸네일 크기 규칙: 짧은 변을 shortSide로 줄이되 긴 변은 maxLongSide를 넘지 않는다(확대 없음). */
export interface ThumbSpec {
  shortSide: number;
  maxLongSide: number;
}

export const DEFAULT_THUMB: ThumbSpec = { shortSide: 256, maxLongSide: 1024 };

/** 썸네일 크기(순수 함수). */
export function thumbDimensions(
  width: number,
  height: number,
  spec: ThumbSpec = DEFAULT_THUMB,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 1, height: 1 };
  const scale = Math.min(
    1,
    spec.shortSide / Math.min(width, height),
    spec.maxLongSide / Math.max(width, height),
  );
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const THUMB_TYPE = 'image/webp';
const THUMB_QUALITY = 0.82;

function drawScaled(ctx: Context2D | null, bitmap: ImageBitmap, width: number, height: number) {
  if (!ctx) throw new Error('canvas를 쓸 수 없습니다');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, width, height);
}

/** 줄여 그려 WebP로 만든다. OffscreenCanvas가 없는 브라우저는 canvas 요소를 쓴다. */
async function drawThumb(bitmap: ImageBitmap, width: number, height: number): Promise<Blob> {
  if (typeof OffscreenCanvas === 'function') {
    const canvas = new OffscreenCanvas(width, height);
    drawScaled(canvas.getContext('2d'), bitmap, width, height);
    return canvas.convertToBlob({ type: THUMB_TYPE, quality: THUMB_QUALITY });
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  drawScaled(canvas.getContext('2d'), bitmap, width, height);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('썸네일을 만들지 못했습니다'))),
      THUMB_TYPE,
      THUMB_QUALITY,
    ),
  );
}

/** createImageBitmap + (Offscreen)Canvas로 크기를 읽고 썸네일을 만든다. */
export const browserImageCodec: ImageCodec = {
  async analyze(blob, spec) {
    if (typeof createImageBitmap !== 'function')
      throw new Error('이 환경에서는 이미지를 해석할 수 없습니다');
    const bitmap = await createImageBitmap(blob);
    try {
      const { width, height } = bitmap;
      const t = thumbDimensions(width, height, spec);
      const thumb = await drawThumb(bitmap, t.width, t.height);
      return { width, height, thumb };
    } finally {
      bitmap.close();
    }
  },
};
