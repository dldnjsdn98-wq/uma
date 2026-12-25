/** 사진 파일 → 픽셀 → 읽기. 사진은 기기 안에서만 읽고 저장하지 않는다 */
import { ASSET_BASE } from '@uma/runtime';
import type { RgbaImage } from '@uma/vision';
import type { CardName } from './card-name.ts';
import { readPhoto, type PhotoRead } from './photo.ts';
import type { SkillTextContext } from './skill-text.ts';

/** 이보다 큰 사진은 줄여 읽는다(화소 수) */
const MAX_PIXELS = 8_000_000;

async function decode(file: Blob): Promise<RgbaImage> {
  const { readRegion } = await import('@uma/workers/image-io');
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = bitmap;
    const k = Math.min(1, Math.sqrt(MAX_PIXELS / (width * height)));
    const rect = { x: 0, y: 0, width, height };
    return readRegion(bitmap, rect, Math.round(width * k), Math.round(height * k)).image;
  } finally {
    bitmap.close();
  }
}

export async function readFiles(
  files: readonly File[],
  { names, cards }: { names: SkillTextContext; cards: readonly CardName[] },
  o: { signal: AbortSignal; onProgress: (index: number) => void },
): Promise<PhotoRead[]> {
  // OCR 엔진(tesseract.js)은 무거워서 필요할 때만 불러온다
  const { ocrEngine } = await import('@uma/workers/ocr');
  // tesseract Worker에 넘기는 경로는 절대 URL이어야 한다
  const ocr = ocrEngine(new URL(`${ASSET_BASE}/`, document.baseURI).href.replace(/\/$/, ''));
  const out: PhotoRead[] = [];
  for (const [i, file] of files.entries()) {
    o.signal.throwIfAborted();
    o.onProgress(i);
    const named = out.filter((r) => r.cardIds.length > 0).map((r) => r.stats);
    const image = await decode(file);
    out.push(await readPhoto(image, { ocr, names, cards, named, signal: o.signal }));
  }
  return out;
}
