/** 픽셀 단계를 Worker에서 돌리는 PixelBackend(앱 전체에서 Worker 하나 재사용) */
import { pool } from '@uma/workers';
import type { RgbaImage } from '@uma/vision';
import type { ColumnPrep, PixelBackend, StarRegion } from './prepare.ts';

type PixelsApi = {
  prepareColumn(a: {
    src: RgbaImage;
    column: number;
    columns: 1 | 2;
    detail?: boolean;
  }): ColumnPrep;
  goldStars(a: {
    src: RgbaImage;
    column: number;
    columns: 1 | 2;
    regions: StarRegion[];
  }): (1 | 2 | 3 | null)[];
};

const workers = () =>
  pool<PixelsApi>(
    'factor-pixels',
    () => new Worker(new URL('./pixels.worker.ts', import.meta.url), { type: 'module' }),
    1,
  );

export function pixelsWorker(signal?: AbortSignal): PixelBackend {
  return {
    prepareColumn: (src, column, columns, detail) =>
      workers().call('prepareColumn', { src, column, columns, detail }, { signal }),
    goldStars: (src, column, columns, regions) =>
      workers().call('goldStars', { src, column, columns, regions: [...regions] }, { signal }),
  };
}
