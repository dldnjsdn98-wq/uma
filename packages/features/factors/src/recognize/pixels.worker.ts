/// <reference lib="webworker" />
/**
 * 사진 인식 픽셀 단계 Worker(메인 스레드를 막지 않게). OCR은 tesseract 자체 Worker에서 돈다.
 */
import { exposeWorker } from '@uma/workers';
import { goldStars, prepareColumn, type StarRegion } from './prepare.ts';
import type { RgbaImage } from '@uma/vision';

exposeWorker(
  {
    prepareColumn: (a: { src: RgbaImage; column: number; columns: 1 | 2; detail?: boolean }) =>
      prepareColumn(a.src, a.column, a.columns, a.detail),
    goldStars: (a: { src: RgbaImage; column: number; columns: 1 | 2; regions: StarRegion[] }) =>
      goldStars(a.src, a.column, a.columns, a.regions),
  },
  self as unknown as Parameters<typeof exposeWorker>[1],
);
