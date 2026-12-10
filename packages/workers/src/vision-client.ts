/**
 * 비전 Worker 사용(메인 스레드). 앱 전체에서 Worker 하나를 재사용한다(엔진·템플릿 재초기화 없음).
 *
 *   const r = await visionWorker().call('matchOwnership', { image, kind, assetBase }, { onProgress, signal });
 */
import { pool, type WorkerPool } from './pool.ts';
import type { VisionApi } from './vision-api.ts';

export type {
  VisionApi,
  VisionProgress,
  MatchOwnershipArgs,
  MatchOwnershipResult,
} from './vision-api.ts';

export function visionWorker(): WorkerPool<VisionApi> {
  return pool<VisionApi>(
    'vision',
    () => new Worker(new URL('./vision.worker.ts', import.meta.url), { type: 'module' }),
    1,
  );
}

/** 상대 경로(ASSET_BASE)를 Worker에 넘길 절대 URL로 */
export function absoluteAssetBase(base: string): string {
  return new URL(base.endsWith('/') ? base : `${base}/`, document.baseURI).href.replace(/\/$/, '');
}
