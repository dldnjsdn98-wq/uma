/** 앱에서 인자 사진을 인식할 때 쓰는 설정(번들 OCR, Worker 픽셀 단계)과 실패 안내. 편집기와 재획득 화면이 함께 쓴다 */
import { ASSET_BASE } from '@uma/runtime';
import { toast } from '@uma/ui';
import type { RgbaImage } from '@uma/vision';
import { ocrEngine } from '@uma/workers/ocr';
import { absoluteAssetBase } from '@uma/workers/vision';
import { m } from '../messages.ts';
import { RecognizeError, recognizeFactorImages } from './recognize.ts';
import { pixelsWorker } from './worker-client.ts';

export const recognizeInApp = (
  images: RgbaImage[],
  opts: {
    columns: 1 | 2;
    detail: ReadonlySet<number>;
    signal: AbortSignal;
    onProgress: (done: number, total: number) => void;
  },
) =>
  recognizeFactorImages(images, {
    ...opts,
    ocr: ocrEngine(absoluteAssetBase(ASSET_BASE)),
    // 별 줄·이진화·금색 성분은 Worker에서(메인 스레드를 막지 않게)
    pixels: pixelsWorker(opts.signal),
  });

export function showRecognizeFailure(e: unknown, aborted: boolean) {
  const code = e instanceof RecognizeError ? e.code : null;
  if (aborted || code === 'aborted') toast.show(m.photos.canceled);
  else if (code === 'no-stars') toast.error(m.photos.noStars);
  else toast.error(m.photos.failed);
}
