/// <reference lib="webworker" />
/**
 * 비전 Worker 진입점. OpenCV.js를 여기서 한 번만 초기화하고, 템플릿은 로더가 메모리·Cache Storage에 둔다.
 * 사진은 이 Worker 안에서만 처리하며 어디로도 보내지 않는다.
 */
import cvModule from '@techstark/opencv-js';
import {
  cutAboveUnreleased,
  readPhotoLimitBreaks,
  createFrameAnalyzer,
  createOrbMatcher,
  createPooledOrbMatcher,
  resolveOpenCv,
  stitch,
  type FeatureMatcher,
  type FrameAnalyzer,
  type OpenCv,
  type RgbaImage,
} from '@uma/vision';
import { exposeWorker } from './expose.ts';
import { createProfileStabilizer } from './stable-profiles.ts';
import { withTransfer, type CallContext } from './protocol.ts';
import { createTemplateLoader, type TemplateLoader } from './templates.ts';
import type {
  FrameIngestArgs,
  MatchOwnershipArgs,
  MatchOwnershipResult,
  VisionApi,
  VisionProgress,
} from './vision-api.ts';
import type { StitchInput, StitchOptions } from '@uma/vision';

let engine: Promise<{ cv: OpenCv; matcher: FeatureMatcher; live: FeatureMatcher }> | null = null;
const getEngine = () =>
  (engine ??= resolveOpenCv(cvModule).then(({ cv }) => ({
    cv,
    matcher: createOrbMatcher(cv),
    // 실시간 인식(T04): LSH 색인 대조(프레임 영역을 1초 안팎에)
    live: createPooledOrbMatcher(cv),
  })));
// 실패하면 다음 요청에서 다시 시도
const loaders = new Map<string, TemplateLoader>();
const loaderFor = (assetBase: string) => {
  let l = loaders.get(assetBase);
  if (!l) loaders.set(assetBase, (l = createTemplateLoader({ assetBase })));
  return l;
};

const progress = (ctx: CallContext, p: VisionProgress) => ctx.progress(p);

// ── 실시간 인식(T04) ─────────────────────────────────────────────────────────
// 분석기는 하나만 둔다(프레임을 id로 공유). ORB 엔진은 영역 대조 때만 준비하고(판별·돌파·인자 카드는 OpenCV 없이),
// 템플릿은 마지막으로 받은 assetBase에서 읽는다.
let frameAssetBase = '';
const lazyMatcher: FeatureMatcher = {
  async match(image, templates, opts) {
    const { live } = await getEngine().catch((e) => {
      engine = null;
      throw e;
    });
    return live.match(image, templates, opts);
  },
  dispose() {},
};
let analyzer: FrameAnalyzer | null = null;
/** 프레임마다 복제되어 오는 프로필을 내용이 같으면 같은 배열로(분석기 프로필 캐시가 살아 있게) */
const stableProfiles = createProfileStabilizer<FrameIngestArgs['profiles'][number]>();
const current = (): FrameAnalyzer =>
  (analyzer ??= createFrameAnalyzer({
    matcher: lazyMatcher,
    templates: async (kind) => (await loaderFor(frameAssetBase).load(kind)).templates,
  }));

/** ImageBitmap → RGBA(OffscreenCanvas). 다 읽으면 bitmap을 닫는다 */
function toRgba(p: ImageBitmap | RgbaImage): RgbaImage {
  if ('data' in p) return p;
  const c = new OffscreenCanvas(p.width, p.height);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(p, 0, 0);
  const d = ctx.getImageData(0, 0, p.width, p.height);
  p.close();
  return { width: d.width, height: d.height, data: d.data };
}

/**
 * 프로필은 메시지로 매 프레임 새 객체(구조적 복제)로 들어와, 객체 동일성으로 기억하는 resolveProfile 캐시가
 * 매번 비워졌다. 내용이 같으면 지난 객체를 그대로 넘긴다.
 */
let lastProfiles: { key: string; value: FrameIngestArgs['profiles'] } | null = null;
function stableProfiles(p: FrameIngestArgs['profiles']): FrameIngestArgs['profiles'] {
  const key = JSON.stringify(p);
  if (lastProfiles?.key === key) return lastProfiles.value;
  lastProfiles = { key, value: p };
  return p;
}

exposeWorker(
  {
    async matchOwnership(args: MatchOwnershipArgs, ctx): Promise<MatchOwnershipResult> {
      progress(ctx, { stage: 'engine' });
      const { matcher } = await getEngine().catch((e) => {
        engine = null;
        throw e;
      });
      progress(ctx, { stage: 'templates' });
      const loaded = await loaderFor(args.assetBase).load(args.kind);
      const cut =
        args.kind === 'cards' && args.stopAtUnreleased
          ? cutAboveUnreleased(args.image, args.stopAtUnreleased.gameWidth)
          : { image: args.image, cutAt: null };
      if (cut.image.height < 8)
        return {
          groups: [],
          scale: 1,
          keypoints: 0,
          templatesDownloaded: loaded.downloaded,
          cutAt: cut.cutAt,
        };
      const r = await matcher.match(cut.image, loaded.templates, {
        ...(args.params ? { params: args.params } : {}),
        signal: ctx.signal,
        onProgress: (done, total) => progress(ctx, { stage: 'match', done, total }),
      });
      const limitBreaks = args.readLimitBreaks
        ? readPhotoLimitBreaks(cut.image, r.groups)
        : undefined;
      return {
        ...r,
        templatesDownloaded: loaded.downloaded,
        cutAt: cut.cutAt,
        ...(limitBreaks ? { limitBreaks } : {}),
      };
    },
    stitch(args: { inputs: StitchInput[]; opts?: StitchOptions }) {
      const r = stitch(args.inputs, args.opts);
      if (!r.ok) return r;
      const buf = r.image.data.buffer as ArrayBuffer;
      return withTransfer(r, [buf]);
    },
    async frameIngest(args: FrameIngestArgs) {
      return current().ingest(toRgba(args.pixels), {
        profiles: stableProfiles(args.profiles),
        manualArea: args.manualArea ?? null,
        diagnostics: args.diagnostics ?? false,
        areaCandidates: args.areaCandidates ?? [],
        occlusions: args.occlusions ?? [],
        ...(args.stream !== undefined ? { stream: args.stream } : {}),
      });
    },
    async frameMatch(args: Parameters<VisionApi['frameMatch']>[0]) {
      frameAssetBase = args.assetBase;
      return current().match(args.id, args.rect, args.kind, args.params);
    },
    frameLimitBreaks: (args: Parameters<VisionApi['frameLimitBreaks']>[0]) =>
      current().limitBreaks(args.id, args.arts, args.spec, args.slack),
    frameFactorCards: (args: Parameters<VisionApi['frameFactorCards']>[0]) =>
      current().factorCards(args.id, args.rect, args.columns),
    async frameFactorNames(args: Parameters<VisionApi['frameFactorNames']>[0]) {
      const imgs = await current().factorNames(args.id, args.cards);
      return withTransfer(
        imgs,
        imgs.map((i) => i.data.buffer as ArrayBuffer),
      );
    },
    async frameCrop(args: Parameters<VisionApi['frameCrop']>[0]) {
      const img = await current().crop(args.id, args.rect, args.maxWidth);
      return withTransfer(img, [img.data.buffer as ArrayBuffer]);
    },
    frameRelease(args: { id: number }) {
      current().release(args.id);
      return { ok: true as const };
    },
    frameReset(args: { keepCalibration?: boolean; stream?: string }) {
      current().reset(args);
      return { ok: true as const };
    },
  },
  self as unknown as DedicatedWorkerGlobalScope,
);
