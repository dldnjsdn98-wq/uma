/**
 * 비전 Worker 사용(메인 스레드). 앱 전체에서 Worker 하나를 재사용한다(엔진·템플릿 재초기화 없음).
 *
 *   const r = await visionWorker().call('matchOwnership', { image, kind, assetBase }, { onProgress, signal });
 */
import { pool, type WorkerPool } from './pool.ts';
import type { VisionApi } from './vision-api.ts';
import type { TemplateKind } from './templates.ts';
import type { Frame, LimitBreakSpec } from '@uma/schema/capture';
import type {
  FactorCardHit,
  FrameInfo,
  IngestOptions,
  MatchParams,
  Rect,
  RgbaImage,
} from '@uma/vision';

export type {
  VisionApi,
  VisionProgress,
  MatchOwnershipArgs,
  MatchOwnershipResult,
  FrameIngestArgs,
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

/**
 * 실시간 인식(T04)용 프레임 분석기 손잡이. @uma/capture의 FrameAnalyzerPort 모양이다.
 * 프레임 그림(ImageBitmap·RGBA 버퍼)은 Worker로 소유권을 넘기고(메인 스레드 복사 없음), 판별·대조·돌파·인자 카드 찾기는
 * 모두 Worker 안에서 한다. 프레임은 Worker 메모리에 최근 3장만 있고 저장·전송하지 않는다.
 */
export function frameAnalyzerClient(assetBase: string, signal?: AbortSignal) {
  const w = visionWorker();
  const o = signal ? { signal } : {};
  return {
    ingest(frame: Frame, opts: IngestOptions): Promise<FrameInfo> {
      const p = frame.pixels as ImageBitmap | RgbaImage;
      const transfer: Transferable[] = 'data' in p ? [p.data.buffer as ArrayBuffer] : [p];
      return w.call(
        'frameIngest',
        {
          pixels: p,
          profiles: opts.profiles,
          manualArea: opts.manualArea ?? null,
          diagnostics: opts.diagnostics ?? false,
          areaCandidates: opts.areaCandidates ?? [],
          occlusions: opts.occlusions ?? [],
          ...(opts.stream !== undefined ? { stream: opts.stream } : {}),
        },
        { ...o, transfer },
      );
    },
    match: (id: number, rect: Rect, kind: TemplateKind, params?: Partial<MatchParams>) =>
      w.call('frameMatch', { id, rect, kind, assetBase, ...(params ? { params } : {}) }, o),
    limitBreaks: (id: number, arts: readonly Rect[], spec: LimitBreakSpec, slack?: number) =>
      w.call('frameLimitBreaks', { id, arts: [...arts], spec, ...(slack ? { slack } : {}) }, o),
    factorCards: (id: number, rect: Rect, columns: number) =>
      w.call('frameFactorCards', { id, rect, columns }, o),
    factorNames: (
      id: number,
      cards: readonly Pick<FactorCardHit, 'name' | 'whiteText' | 'whiteMin' | 'background'>[],
    ) =>
      w.call(
        'frameFactorNames',
        {
          id,
          cards: cards.map((c) => ({
            name: c.name,
            whiteText: c.whiteText,
            whiteMin: c.whiteMin,
            background: c.background,
          })),
        },
        o,
      ),
    crop: (id: number, rect: Rect, maxWidth?: number) =>
      w.call('frameCrop', { id, rect, ...(maxWidth ? { maxWidth } : {}) }, o),
    release(id: number): void {
      void w.call('frameRelease', { id }).catch(() => undefined);
    },
    reset(opts?: { keepCalibration?: boolean; stream?: string }): void {
      void w.call('frameReset', opts ?? {}).catch(() => undefined);
    },
  };
}
