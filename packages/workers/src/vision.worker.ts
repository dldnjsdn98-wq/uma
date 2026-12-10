/// <reference lib="webworker" />
/**
 * 비전 Worker 진입점. OpenCV.js를 여기서 한 번만 초기화하고, 템플릿은 로더가 메모리·Cache Storage에 둔다.
 * 사진은 이 Worker 안에서만 처리하며 어디로도 보내지 않는다.
 */
import cvModule from '@techstark/opencv-js';
import {
  createOrbMatcher,
  resolveOpenCv,
  stitch,
  type FeatureMatcher,
  type OpenCv,
} from '@uma/vision';
import { exposeWorker } from './expose.ts';
import { withTransfer, type CallContext } from './protocol.ts';
import { createTemplateLoader, type TemplateLoader } from './templates.ts';
import type { MatchOwnershipArgs, MatchOwnershipResult, VisionProgress } from './vision-api.ts';
import type { StitchInput, StitchOptions } from '@uma/vision';

let engine: Promise<{ cv: OpenCv; matcher: FeatureMatcher }> | null = null;
const getEngine = () =>
  (engine ??= resolveOpenCv(cvModule).then(({ cv }) => ({ cv, matcher: createOrbMatcher(cv) })));
// 실패하면 다음 요청에서 다시 시도
const loaders = new Map<string, TemplateLoader>();
const loaderFor = (assetBase: string) => {
  let l = loaders.get(assetBase);
  if (!l) loaders.set(assetBase, (l = createTemplateLoader({ assetBase })));
  return l;
};

const progress = (ctx: CallContext, p: VisionProgress) => ctx.progress(p);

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
      const r = await matcher.match(args.image, loaded.templates, {
        signal: ctx.signal,
        onProgress: (done, total) => progress(ctx, { stage: 'match', done, total }),
      });
      return { ...r, templatesDownloaded: loaded.downloaded };
    },
    stitch(args: { inputs: StitchInput[]; opts?: StitchOptions }) {
      const r = stitch(args.inputs, args.opts);
      if (!r.ok) return r;
      const buf = r.image.data.buffer as ArrayBuffer;
      return withTransfer(r, [buf]);
    },
    async warmup(args: { assetBase: string; kinds: ('cards' | 'supports')[] }) {
      await getEngine();
      await Promise.all(args.kinds.map((k) => loaderFor(args.assetBase).load(k)));
      return { ready: true as const };
    },
  },
  self as unknown as DedicatedWorkerGlobalScope,
);
