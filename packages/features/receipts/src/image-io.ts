/**
 * 브라우저 이미지 입출력(메인 스레드). 사진은 기기 안에서만 다루고 어디로도 보내지 않는다.
 */
import type { RgbaImage } from '@uma/vision';
import type { ProbeResult } from './actions.ts';
import { PROBE_POINT } from './presets.ts';

type Canvas2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function canvas(w: number, h: number): { c: OffscreenCanvas | HTMLCanvasElement; ctx: Canvas2D } {
  const c =
    typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(w, h)
      : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = c.getContext('2d', { willReadFrequently: true }) as Canvas2D | null;
  if (!ctx) throw new Error('캔버스를 만들 수 없습니다');
  return { c, ctx };
}

/** 크기와 자동 감지 위치의 색 */
export async function probeImage(blob: Blob): Promise<ProbeResult> {
  const bmp = await createImageBitmap(blob);
  try {
    const { ctx } = canvas(1, 1);
    const x = Math.floor(bmp.width * PROBE_POINT.x);
    const y = Math.floor(bmp.height * PROBE_POINT.y);
    ctx.drawImage(bmp, x, y, 1, 1, 0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return { width: bmp.width, height: bmp.height, rgb: [d[0]!, d[1]!, d[2]!] };
  } finally {
    bmp.close();
  }
}

/** 원본 해상도 RGBA */
export async function decodeImage(blob: Blob): Promise<RgbaImage> {
  const bmp = await createImageBitmap(blob);
  try {
    const { ctx } = canvas(bmp.width, bmp.height);
    ctx.drawImage(bmp, 0, 0);
    const d = ctx.getImageData(0, 0, bmp.width, bmp.height);
    return { width: d.width, height: d.height, data: d.data };
  } finally {
    bmp.close();
  }
}

/** RGBA → PNG */
export async function encodePng(img: RgbaImage): Promise<Blob> {
  const { c, ctx } = canvas(img.width, img.height);
  const data = new ImageData(
    new Uint8ClampedArray(img.data.buffer as ArrayBuffer, img.data.byteOffset, img.data.byteLength),
    img.width,
    img.height,
  );
  ctx.putImageData(data, 0, 0);
  if ('convertToBlob' in c) return c.convertToBlob({ type: 'image/png' });
  return new Promise((resolve, reject) =>
    (c as HTMLCanvasElement).toBlob(
      (b) => (b ? resolve(b) : reject(new Error('PNG로 바꾸지 못했습니다'))),
      'image/png',
    ),
  );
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
