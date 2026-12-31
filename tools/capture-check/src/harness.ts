/**
 * 화면 인식 측정 도구(T04): 녹화(합성 또는 실제)를 @uma/capture 파이프라인에 그대로 흘려 정확도를 잰다.
 * 브라우저 Worker 대신 같은 분석기(createFrameAnalyzer)를 Node에서 직접 돌린다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { createWorker } from 'tesseract.js';
import {
  arraySource,
  createCapturePipeline,
  createRecognizerRegistry,
  loadPhoneProfiles,
  loadScreenProfiles,
  mergeProfiles,
  localAnalyzer,
  registerDefaultRecognizers,
  type RecognitionEvent,
  type SamplerOptions,
  type SupportName,
} from '@uma/capture';
import {
  createFrameAnalyzer,
  createPooledOrbMatcher,
  createTesseractOcr,
  resolveOpenCv,
  type OcrEngine,
  type OpenCv,
  type OrbTemplateView,
  type TemplateKindName,
  type TesseractCreateWorker,
} from '@uma/vision';
import type { NormRect, ScreenProfile } from '@uma/schema/capture';
import type { CaptureScenario, ScenarioTruth } from '../../../fixtures/capture/screens.mjs';

export { hasKoreanFont } from '../../../fixtures/shared/korean-font.ts';

const require = createRequire(import.meta.url);
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const VISION = path.join(ROOT, 'packages/assets/vision');
const RECORDINGS = path.join(ROOT, 'fixtures/capture/recordings');

/**
 * 합성 화면 전용 프로필(fixtures/capture/synthetic-profiles.json) + 폰 프로필. 합성 녹화는 이 틀로 그린다.
 * 앱 기본 프로필(loadScreenProfiles())은 실기기 보정값이라 합성 화면과 맞지 않는다.
 */
export function syntheticProfiles(): readonly ScreenProfile[] {
  const raw: unknown = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'fixtures/capture/synthetic-profiles.json'), 'utf8'),
  );
  return mergeProfiles(loadScreenProfiles(raw), loadPhoneProfiles());
}

let cvPromise: Promise<{ cv: OpenCv }> | null = null;
export function loadCv(): Promise<{ cv: OpenCv }> {
  // CJS로 읽는다(ESM 네임스페이스는 then 때문에 await가 깨진다)
  cvPromise ??= resolveOpenCv(require('@techstark/opencv-js') as OpenCv);
  return cvPromise;
}

const templateCache = new Map<string, OrbTemplateView[]>();
export function readTemplates(kind: TemplateKindName): OrbTemplateView[] {
  const hit = templateCache.get(kind);
  if (hit) return hit;
  const meta = JSON.parse(fs.readFileSync(path.join(VISION, `orb-${kind}.json`), 'utf8')) as {
    items: { id: string; count: number; offset: number }[];
  };
  const buf = fs.readFileSync(path.join(VISION, `orb-${kind}.bin`));
  const bin = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
  const list = meta.items.map((it) => ({
    id: it.id,
    count: it.count,
    points: new Float32Array(bin, it.offset, it.count * 2),
    descriptors: new Uint8Array(bin, it.offset + it.count * 8, it.count * 32),
  }));
  templateCache.set(kind, list);
  return list;
}

export function nodeOcr(): OcrEngine {
  // 앱처럼 한글·영문 학습 데이터를 한 폴더에 둔다
  const langPath = fs.mkdtempSync(path.join(os.tmpdir(), 'uma-ocr-'));
  for (const lang of ['kor', 'eng'])
    fs.copyFileSync(
      path.join(
        path.dirname(require.resolve(`@tesseract.js-data/${lang}/package.json`)),
        `4.0.0_best_int/${lang}.traineddata.gz`,
      ),
      path.join(langPath, `${lang}.traineddata.gz`),
    );
  return createTesseractOcr({
    createWorker: createWorker as unknown as TesseractCreateWorker,
    workerOptions: { langPath, gzip: true, cachePath: os.tmpdir(), cacheMethod: 'none' },
  });
}

export interface RunResult {
  events: RecognitionEvent[];
  /** 프레임별 판별 결과 */
  kinds: string[];
  /** 프레임당 처리 시간(ms) */
  ms: number[];
  processed: number;
  skipped: number;
}

/** 프레임열 하나를 파이프라인으로 돌린다(3fps 소스, 샘플러 3fps) */
export async function runFrames(
  frames: CaptureScenario['frames'],
  o: {
    ocr?: OcrEngine | null;
    factorNames?: readonly string[];
    /** SSR 서포트 이름·칭호(상세 화면 카드명 OCR 교차 확인) */
    supportNames?: readonly SupportName[];
    /** 기본은 합성 화면 전용 프로필 */
    profiles?: readonly ScreenProfile[];
    /** 게임 영역 후보(실기기 안전 영역 등) */
    areaCandidates?: readonly NormRect[];
    /** 프레임에 찍힌 우리 패널·버블(정규화). 도중에 달라지면 함수로 준다 */
    occlusions?: readonly NormRect[] | (() => readonly NormRect[]);
    /** 샘플러 설정(기본 초당 3장, 비슷한 프레임은 건너뜀) */
    sampler?: SamplerOptions;
    /** 진단 줄 받기(숫자·id만) */
    debug?: (line: string) => void;
  } = {},
): Promise<RunResult> {
  const { cv } = await loadCv();
  const matcher = createPooledOrbMatcher(cv);
  const analyzer = localAnalyzer(
    createFrameAnalyzer({ matcher, templates: async (k) => readTemplates(k) }),
  );
  const registry = createRecognizerRegistry();
  registerDefaultRecognizers(registry);
  const events: RecognitionEvent[] = [];
  const kinds: string[] = [];
  const ms: number[] = [];
  const pipeline = createCapturePipeline({
    source: arraySource(frames, { intervalMs: 1000 / 3 }),
    analyzer,
    profiles: o.profiles ?? syntheticProfiles(),
    ...(o.areaCandidates ? { areaCandidates: () => o.areaCandidates! } : {}),
    ...(o.occlusions && {
      occlusions: () => (typeof o.occlusions === 'function' ? o.occlusions() : o.occlusions!),
    }),
    registry,
    ocr: o.ocr ?? null,
    recognizer: {
      ...(o.factorNames ? { factorNames: o.factorNames } : {}),
      ...(o.supportNames ? { supportNames: o.supportNames } : {}),
    },
    sampler: { fps: 3, ...o.sampler },
    ...(o.debug ? { debug: () => o.debug! } : {}),
    onEvent: (e) => events.push(e),
    onFrame: (info, s) => {
      kinds.push(info.kind);
      ms.push(s.lastMs);
    },
  });
  await pipeline.run();
  matcher.dispose();
  return {
    events,
    kinds,
    ms,
    processed: pipeline.stats.processed,
    skipped: pipeline.stats.sampler.skippedSimilar + pipeline.stats.sampler.skippedRate,
  };
}

type Cand = Extract<RecognitionEvent, { type: 'candidate' }>;
type Fac = Extract<RecognitionEvent, { type: 'factor' }>;

export function finalCandidates(events: RecognitionEvent[], target: 'cards' | 'supports'): Cand[] {
  const m = new Map<string, Cand>();
  for (const e of events) if (e.type === 'candidate' && e.target === target) m.set(e.key, e);
  return [...m.values()];
}
export function finalFactors(events: RecognitionEvent[]): Fac[] {
  const m = new Map<string, Fac>();
  for (const e of events) if (e.type === 'factor') m.set(e.key, e);
  return [...m.values()];
}

export interface Score {
  label: string;
  truth: number;
  /** 정답을 대표 후보로 찾은 수 */
  found: number;
  /** 후보 수 */
  predicted: number;
  /** 대표 후보가 정답이 아닌 후보 수 */
  wrong: number;
  /** 같은 정답을 두 번 이상 낸 후보 수(중복 제거 실패) */
  duplicates: number;
  /** 보조 지표(돌파·별·색 등): 이름 → [맞음, 전체] */
  extra: Record<string, [number, number]>;
}

export function scoreOwnership(
  label: string,
  cands: Cand[],
  truth: NonNullable<ScenarioTruth['cards']> | NonNullable<ScenarioTruth['supports']>,
): Score {
  const ids = truth.map((t) => (typeof t === 'string' ? t : t.id));
  const lbOf = new Map(truth.filter((t) => typeof t !== 'string').map((t) => [t.id, t.limitBreak]));
  const tops = cands.map((c) => c.alternatives[0]?.id ?? '');
  const found = new Set(tops.filter((id) => ids.includes(id)));
  const count = new Map<string, number>();
  for (const id of tops) count.set(id, (count.get(id) ?? 0) + 1);
  const extra: Score['extra'] = {};
  if (lbOf.size) {
    let ok = 0;
    let n = 0;
    let unread = 0;
    for (const c of cands) {
      const id = c.alternatives[0]?.id ?? '';
      if (!lbOf.has(id)) continue;
      n++;
      if (c.limitBreak === null || c.limitBreak === undefined) unread++;
      else if (c.limitBreak === lbOf.get(id)) ok++;
    }
    extra['돌파 정답'] = [ok, n];
    extra['돌파 미입력'] = [unread, n];
  }
  return {
    label,
    truth: ids.length,
    found: found.size,
    predicted: cands.length,
    wrong: tops.filter((id) => !ids.includes(id)).length,
    duplicates: [...count.entries()]
      .filter(([id, n]) => ids.includes(id) && n > 1)
      .reduce((s, [, n]) => s + n - 1, 0),
    extra,
  };
}

export function scoreFactors(
  label: string,
  facs: Fac[],
  truth: NonNullable<ScenarioTruth['factors']>,
): Score {
  const byName = new Map(truth.map((t) => [t.name, t]));
  const names = facs.map((f) => f.name);
  const found = new Set(names.filter((n): n is string => !!n && byName.has(n)));
  let stars = 0;
  let color = 0;
  let conflict = 0;
  for (const f of facs) {
    const t = f.name ? byName.get(f.name) : undefined;
    if (f.conflict) conflict++;
    if (!t) continue;
    if (f.stars === t.stars) stars++;
    if (f.color === t.color) color++;
  }
  const count = new Map<string, number>();
  for (const n of names) if (n) count.set(n, (count.get(n) ?? 0) + 1);
  return {
    label,
    truth: truth.length,
    found: found.size,
    predicted: facs.length,
    wrong: names.filter((n) => !n || !byName.has(n)).length,
    duplicates: [...count.values()].filter((n) => n > 1).reduce((s, n) => s + n - 1, 0),
    extra: {
      '별 정답': [stars, found.size],
      '색 정답': [color, found.size],
      충돌: [conflict, facs.length],
    },
  };
}

/** 판별 정확도: 맞은 프레임/전체 */
export function scoreKinds(kinds: string[], expected: string[] | string): [number, number] {
  let ok = 0;
  kinds.forEach((k, i) => {
    const e = typeof expected === 'string' ? expected : expected[i];
    if (k === e) ok++;
  });
  return [ok, kinds.length];
}

/**
 * 실제 녹화 읽기: fixtures/capture/recordings/<이름>/{truth.json, frames/*.png|jpg}
 * (영상은 ffmpeg로 프레임을 뽑아 둔다. README 참고). 없으면 빈 배열.
 */
export function loadRecordings(): CaptureScenario[] {
  if (!fs.existsSync(RECORDINGS)) return [];
  return fs
    .readdirSync(RECORDINGS, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(RECORDINGS, d.name, 'truth.json')))
    .map((d) => {
      const dir = path.join(RECORDINGS, d.name);
      const truth = JSON.parse(
        fs.readFileSync(path.join(dir, 'truth.json'), 'utf8'),
      ) as ScenarioTruth & {
        kind: string;
        frameKinds?: string[];
      };
      const files = fs
        .readdirSync(path.join(dir, 'frames'))
        .filter((f) => /\.(png|jpe?g|webp)$/i.test(f))
        .sort();
      return {
        name: `실제:${d.name}`,
        kind: truth.kind,
        ...(truth.frameKinds ? { frameKinds: truth.frameKinds } : {}),
        truth,
        frames: files.map((f) => async () => {
          const { data, info } = await sharp(path.join(dir, 'frames', f))
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });
          return {
            width: info.width,
            height: info.height,
            data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length),
          };
        }),
      };
    });
}

export const pct = ([a, b]: [number, number]): string =>
  b ? `${((a / b) * 100).toFixed(1)}% (${a}/${b})` : '—';
