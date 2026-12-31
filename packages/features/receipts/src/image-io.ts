/**
 * 영수증용 이미지 입출력(메인 스레드): 자동 감지 픽셀, 원본 RGBA, PNG. 캔버스는 @uma/workers/image-io를 쓴다.
 * 사진은 기기 안에서만 다루고 어디로도 보내지 않는다.
 */
import type { RgbaImage } from '@uma/vision';
import { createCanvas2d, readPixel, readRegion } from '@uma/workers/image-io';
import { PROBE_POINT } from './presets.ts';
import type { ProbeResult } from './work-store.ts';

/** 크기와 자동 감지 위치의 색 */
export async function probeImage(blob: Blob): Promise<ProbeResult> {
  const bmp = await createImageBitmap(blob);
  try {
    const { width, height } = bmp;
    const x = Math.floor(width * PROBE_POINT.x);
    const y = Math.floor(height * PROBE_POINT.y);
    return { width, height, rgb: readPixel(bmp, x, y) };
  } finally {
    bmp.close();
  }
}

/** 원본 해상도 RGBA */
export async function decodeImage(blob: Blob): Promise<RgbaImage> {
  const bmp = await createImageBitmap(blob);
  try {
    const { width, height } = bmp;
    return readRegion(bmp, { x: 0, y: 0, width, height }, width, height).image;
  } finally {
    bmp.close();
  }
}

/** RGBA → PNG */
export async function encodePng(img: RgbaImage): Promise<Blob> {
  const { canvas, ctx } = createCanvas2d(img.width, img.height);
  const data = new ImageData(
    new Uint8ClampedArray(img.data.buffer as ArrayBuffer, img.data.byteOffset, img.data.byteLength),
    img.width,
    img.height,
  );
  ctx.putImageData(data, 0, 0);
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type: 'image/png' });
  return new Promise((resolve, reject) =>
    (canvas as HTMLCanvasElement).toBlob(
      (b) => (b ? resolve(b) : reject(new Error('PNG로 바꾸지 못했습니다'))),
      'image/png',
    ),
  );
}
