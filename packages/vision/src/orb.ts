/**
 * ORB 특징점 대조(IMP-01 엔진). OpenCV.js 모듈은 호출하는 쪽(Worker)이 주입한다.
 *
 * 처리(현행 파라미터 기준, docs/analysis/A-shell-collection.md 2.4.1):
 *  1) 폭 1100px 이하로 축소(확대 없음) → 회색조
 *  2) ORB 특징점: 개수 = clamp(ceil(면적/220), 6000, 16000), scale 1.2, 8단, edge 15, WTA_K 2, Harris, patch 31, fast 10
 *  3) 템플릿마다 kNN(k=2, query=템플릿, train=사진) → Lowe ratio 0.72
 *  4) 좋은 매치 8개 이상이면 RANSAC homography(재투영 4px) → inlier 8개 이상, 비율 0.4 이상만 후보
 *  5) inlier 수 내림차순 정렬 후 35px 이내 결과를 같은 위치의 대안으로 묶음
 */
import { photoMatchScale, type GrayImage, type RgbaImage } from './image.ts';
import { groupByPosition, type CandidateGroup, type MatchHit } from './group.ts';
import { createLshIndex, type LshIndex } from './lsh.ts';

// OpenCV.js는 타입 선언이 없어 느슨하게 받는다(주입 계약: @techstark/opencv-js 5.x 모듈 객체).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type OpenCv = any;

/** 템플릿 하나(@uma/assets parseOrbTemplates 결과와 같은 모양) */
export interface OrbTemplateView {
  id: string;
  count: number;
  /** x0, y0, x1, y1 … (count × 2), 템플릿 좌표 */
  points: Float32Array;
  /** count × 32바이트 */
  descriptors: Uint8Array;
  /** 템플릿 그림 크기(px). 있으면 대조 결과에 카드 사각형(box)을 붙인다 */
  w?: number;
  h?: number;
}

export interface MatchParams {
  /** 입력 폭 상한(px). 넘으면 축소한다 */
  maxWidth: number;
  /** 특징점 개수 = clamp(ceil(면적 / pxPerFeature), min, max) */
  featureBudget: { min: number; max: number; pxPerFeature: number };
  /** Lowe ratio */
  ratio: number;
  /** homography를 시도할 최소 좋은 매치 수 */
  minGoodMatches: number;
  ransacReprojThreshold: number;
  minInliers: number;
  minInlierRatio: number;
  /** 같은 위치로 묶는 거리(px, 축소된 이미지 기준) */
  groupRadius: number;
}

/** 현행(legacy ownership-worker) 파라미터 */
export const DEFAULT_MATCH_PARAMS: MatchParams = Object.freeze({
  maxWidth: 1100,
  featureBudget: Object.freeze({ min: 6000, max: 16000, pxPerFeature: 220 }),
  ratio: 0.72,
  minGoodMatches: 8,
  ransacReprojThreshold: 4,
  minInliers: 8,
  minInlierRatio: 0.4,
  groupRadius: 35,
}) as MatchParams;

/**
 * 사진 등록(IMP-01)의 대조 계획: 크기 배율과 matcher 파라미터.
 * 넓은 화면은 키우므로 그 폭을 줄이지 않게 maxWidth를 올리고, 묶음 거리는 원본 기준(35px)을 유지한다.
 */
export function photoMatchPlan(
  width: number,
  height: number,
): {
  scale: number;
  width: number;
  height: number;
  /** 크기 조정 뒤 좌표의 게임 열 폭(미해방 띠 찾기에 쓴다) */
  gameWidth: number;
  params: Partial<MatchParams>;
} {
  const scale = photoMatchScale(width, height);
  const w = Math.round(width * scale);
  return {
    scale,
    width: w,
    height: Math.max(1, Math.round(height * scale)),
    gameWidth: Math.min(width, (height * 9) / 16) * scale,
    params: {
      maxWidth: Math.max(w, DEFAULT_MATCH_PARAMS.maxWidth),
      groupRadius: DEFAULT_MATCH_PARAMS.groupRadius * Math.max(1, scale),
    },
  };
}

export interface MatchOptions {
  signal?: AbortSignal;
  /** 템플릿 진행률(done/total) */
  onProgress?: (done: number, total: number) => void;
  params?: Partial<MatchParams>;
}

export interface MatchResult {
  /** 위치별 후보(대표 = inlier 최대). 좌표는 입력 이미지 기준 */
  groups: CandidateGroup[];
  /** 입력 → 처리 이미지 배율(1 이하) */
  scale: number;
  /** 사진에서 뽑은 특징점 수 */
  keypoints: number;
}

export interface FeatureMatcher {
  match(
    image: RgbaImage | GrayImage,
    templates: readonly OrbTemplateView[],
    opts?: MatchOptions,
  ): Promise<MatchResult>;
  /** 캐시한 템플릿 기술자(WASM 메모리)를 놓는다 */
  dispose(): void;
}

/**
 * 불러온 OpenCV.js 모듈을 사용 가능한 상태로 만든다.
 * 5.x는 모듈로 풀리는 Promise를, 4.x는 onRuntimeInitialized가 있는 모듈 객체를 준다.
 * 모듈 객체가 then을 가질 수 있어 결과는 { cv }로 감싼다(그대로 await하면 다시 풀려 버린다).
 */
export function resolveOpenCv(mod: OpenCv): Promise<{ cv: OpenCv }> {
  if (mod instanceof Promise) return mod.then((cv: OpenCv) => ({ cv }));
  if (mod?.Mat) return Promise.resolve({ cv: mod });
  return new Promise((resolve) => {
    mod.onRuntimeInitialized = () => resolve({ cv: mod });
  });
}

export class AbortError extends Error {
  override name = 'AbortError';
  constructor() {
    super('aborted');
  }
}

export function featureCount(width: number, height: number, p = DEFAULT_MATCH_PARAMS): number {
  const b = p.featureBudget;
  return Math.max(b.min, Math.min(b.max, Math.ceil((width * height) / b.pxPerFeature)));
}

const isRgba = (img: RgbaImage | GrayImage): boolean =>
  img.data.length === img.width * img.height * 4;

/**
 * 다음 작업 틈에 양보(취소 메시지를 받을 수 있게). setTimeout이 아니라 MessageChannel로 깨운다:
 * 앱이 뒤에 있으면(안드로이드에서 게임을 앞에 둠) 브라우저가 숨은 페이지의 타이머를 1초~1분에 한 번으로 묶어,
 * 프레임 하나에 수십 번 양보하는 매칭이 사실상 멈췄다(T19 실기기). 메시지는 타이머 제한을 받지 않는다.
 */
export const yieldTask = (): Promise<void> => {
  if (typeof MessageChannel === 'undefined') return new Promise((r) => setTimeout(r, 0));
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      resolve();
    };
    ch.port2.postMessage(null);
  });
};

const enumValue = (v: unknown): number =>
  typeof v === 'number' ? v : ((v as { value?: number } | undefined)?.value ?? 0);

/**
 * OpenCV.js로 FeatureMatcher를 만든다. 같은 matcher를 재사용하면 템플릿 기술자 Mat을 다시 만들지 않는다.
 */
export function createOrbMatcher(cv: OpenCv, base?: Partial<MatchParams>): FeatureMatcher {
  // 템플릿 배열 → 기술자 Mat(같은 배열을 다시 넘기면 재사용)
  let cache: { key: readonly OrbTemplateView[]; mats: unknown[] } | null = null;
  const release = () => {
    if (!cache) return;
    for (const m of cache.mats) (m as { delete(): void }).delete();
    cache = null;
  };
  const descriptorMats = (templates: readonly OrbTemplateView[]) => {
    if (cache?.key === templates) return cache.mats;
    release();
    const mats = templates.map((t) => cv.matFromArray(t.count, 32, cv.CV_8U, t.descriptors));
    cache = { key: templates, mats };
    return mats;
  };

  return {
    dispose: release,
    async match(image, templates, opts = {}) {
      const p: MatchParams = { ...DEFAULT_MATCH_PARAMS, ...base, ...opts.params };
      const signal = opts.signal;
      const check = () => {
        if (signal?.aborted) throw new AbortError();
      };
      check();

      // 1) 입력 → 회색조, 폭 상한으로 축소
      const src = isRgba(image)
        ? cv.matFromArray(image.height, image.width, cv.CV_8UC4, image.data)
        : cv.matFromArray(image.height, image.width, cv.CV_8UC1, image.data);
      const gray = new cv.Mat();
      if (isRgba(image)) cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
      else src.copyTo(gray);
      src.delete();
      const scale = Math.min(1, p.maxWidth / image.width);
      if (scale < 1) {
        const w = Math.round(image.width * scale);
        const h = Math.round(image.height * scale);
        cv.resize(gray, gray, new cv.Size(w, h), 0, 0, cv.INTER_AREA);
      }

      // 2) 특징점
      const kp = new cv.KeyPointVector();
      const des = new cv.Mat();
      const mask = new cv.Mat();
      const orb = new cv.ORB(
        featureCount(gray.cols, gray.rows, p),
        1.2,
        8,
        15,
        0,
        2,
        enumValue(cv.ORB_HARRIS_SCORE),
        31,
        10,
      );
      try {
        orb.detectAndCompute(gray, mask, kp, des);
      } finally {
        gray.delete();
        mask.delete();
        orb.delete();
      }
      const keypoints = kp.size() as number;
      // 사진 특징점 좌표를 한 번만 꺼내 둔다
      const kx = new Float32Array(keypoints);
      const ky = new Float32Array(keypoints);
      for (let i = 0; i < keypoints; i++) {
        const pt = kp.get(i).pt;
        kx[i] = pt.x;
        ky[i] = pt.y;
      }
      kp.delete();

      const hits: MatchHit[] = [];
      const matcher = new cv.BFMatcher(cv.NORM_HAMMING, false);
      try {
        const mats = descriptorMats(templates);
        for (let i = 0; i < templates.length; i++) {
          if (i % 10 === 0) {
            opts.onProgress?.(i, templates.length);
            await yieldTask();
            check();
          }
          const hit = matchOne(cv, matcher, templates[i]!, mats[i], des, kx, ky, p);
          if (hit) hits.push(hit);
        }
        opts.onProgress?.(templates.length, templates.length);
      } finally {
        matcher.delete();
        des.delete();
      }

      // 3) 정렬·묶기(축소 좌표에서), 좌표는 입력 기준으로 되돌린다
      const groups = groupByPosition(hits, p.groupRadius).map((g) => rescale(g, scale));
      return { groups, scale, keypoints };
    },
  };
}

function matchOne(
  cv: OpenCv,
  matcher: OpenCv,
  t: OrbTemplateView,
  ref: OpenCv,
  des: OpenCv,
  kx: Float32Array,
  ky: Float32Array,
  p: MatchParams,
): MatchHit | null {
  if (des.rows < 2 || t.count < 2) return null;
  const a: number[] = [];
  const b: number[] = [];
  const pairs = new cv.DMatchVectorVector();
  try {
    matcher.knnMatch(ref, des, pairs, 2);
    const n = pairs.size();
    for (let j = 0; j < n; j++) {
      const pair = pairs.get(j);
      if (pair.size() === 2) {
        const m0 = pair.get(0);
        const m1 = pair.get(1);
        if (m0.distance < p.ratio * m1.distance) {
          a.push(t.points[m0.queryIdx * 2]!, t.points[m0.queryIdx * 2 + 1]!);
          b.push(kx[m0.trainIdx]!, ky[m0.trainIdx]!);
        }
      }
      pair.delete();
    }
  } finally {
    pairs.delete();
  }
  const good = a.length / 2;
  if (good < p.minGoodMatches) return null;
  const srcPts = cv.matFromArray(good, 1, cv.CV_32FC2, a);
  const dstPts = cv.matFromArray(good, 1, cv.CV_32FC2, b);
  const inliers = new cv.Mat();
  let h: OpenCv = null;
  try {
    h = cv.findHomography(srcPts, dstPts, cv.RANSAC, p.ransacReprojThreshold, inliers);
    if (!h || h.empty()) return null;
    let count = 0;
    let x = 0;
    let y = 0;
    const mask = inliers.data as Uint8Array;
    for (let j = 0; j < inliers.rows; j++) {
      if (mask[j]) {
        count++;
        x += b[j * 2]!;
        y += b[j * 2 + 1]!;
      }
    }
    const ratio = count / good;
    if (count < p.minInliers || ratio < p.minInlierRatio) return null;
    const hit: MatchHit = { id: t.id, count, ratio, x: x / count, y: y / count };
    const box = t.w && t.h ? projectBox(h.data64F as Float64Array, t.w, t.h) : null;
    if (box) hit.box = box;
    return hit;
  } finally {
    srcPts.delete();
    dstPts.delete();
    inliers.delete();
    h?.delete();
  }
}

/**
 * homography(템플릿 → 사진)로 템플릿 네 모서리를 옮긴 사각형(축 정렬). 원근이 심하게 뒤틀렸으면(볼록하지
 * 않거나 크기가 비정상) null.
 */
export function projectBox(
  m: ArrayLike<number>,
  w: number,
  h: number,
): { x: number; y: number; width: number; height: number } | null {
  const pts: [number, number][] = [];
  for (const [u, v] of [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ] as const) {
    const d = m[6]! * u + m[7]! * v + m[8]!;
    if (!(Math.abs(d) > 1e-9)) return null;
    pts.push([(m[0]! * u + m[1]! * v + m[2]!) / d, (m[3]! * u + m[4]! * v + m[5]!) / d]);
  }
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const width = Math.max(...xs) - x0;
  const height = Math.max(...ys) - y0;
  if (!(width > 4 && height > 4) || !Number.isFinite(width + height)) return null;
  // 가로세로 비가 템플릿과 크게 다르면(원근 붕괴) 쓰지 않는다
  const r = width / height / (w / h);
  if (r < 0.7 || r > 1.4) return null;
  return { x: x0, y: y0, width, height };
}

function rescale(g: CandidateGroup, scale: number): CandidateGroup {
  if (scale === 1) return g;
  const f = (h: MatchHit): MatchHit => ({
    ...h,
    x: h.x / scale,
    y: h.y / scale,
    ...(h.box
      ? {
          box: {
            x: h.box.x / scale,
            y: h.box.y / scale,
            width: h.box.width / scale,
            height: h.box.height / scale,
          },
        }
      : {}),
  });
  return { x: g.x / scale, y: g.y / scale, hits: g.hits.map(f) };
}

/**
 * 실시간 인식(T04)용 ORB 대조: 모든 템플릿 기술자를 LSH 색인(lsh.ts) 하나에 넣고, 사진 특징점마다 후보 버킷만
 * 해밍 거리로 비교해 가까운 이웃을 찾는다. 전수 비교(createOrbMatcher)보다 계산이 수백 배 적어 프레임 영역 대조에 쓴다.
 * LSH라 좋은 매치 일부를 놓칠 수 있지만, homography 확인에는 inlier 8개면 충분하다.
 * - Lowe ratio는 "다른 템플릿의 가장 가까운 이웃"과 비교한다(같은 템플릿 안 반복 무늬로 버려지지 않게).
 * - 좋은 매치가 minGoodMatches 이상인 템플릿만 RANSAC homography(현행과 같은 inlier 조건)로 확인한다.
 * - 결과 형식·좌표는 createOrbMatcher와 같다.
 */
export function createPooledOrbMatcher(cv: OpenCv, base?: Partial<MatchParams>): FeatureMatcher {
  let cache: {
    key: readonly OrbTemplateView[];
    index: LshIndex;
    /** 기술자 행 → 템플릿 번호 */
    owner: Uint32Array;
    /** 템플릿별 첫 행 */
    start: Uint32Array;
  } | null = null;
  const release = () => {
    cache = null;
  };
  const pooled = (templates: readonly OrbTemplateView[]) => {
    if (cache?.key === templates) return cache;
    release();
    const rows = templates.reduce((s, t) => s + t.count, 0);
    const all = new Uint8Array(rows * 32);
    const owner = new Uint32Array(rows);
    const start = new Uint32Array(templates.length);
    let r = 0;
    templates.forEach((t, i) => {
      start[i] = r;
      all.set(t.descriptors.subarray(0, t.count * 32), r * 32);
      owner.fill(i, r, r + t.count);
      r += t.count;
    });
    cache = { key: templates, index: createLshIndex(all, rows), owner, start };
    return cache;
  };

  return {
    dispose: release,
    async match(image, templates, opts = {}) {
      const p: MatchParams = { ...DEFAULT_MATCH_PARAMS, ...base, ...opts.params };
      if (opts.signal?.aborted) throw new AbortError();
      const src = isRgba(image)
        ? cv.matFromArray(image.height, image.width, cv.CV_8UC4, image.data)
        : cv.matFromArray(image.height, image.width, cv.CV_8UC1, image.data);
      const gray = new cv.Mat();
      if (isRgba(image)) cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
      else src.copyTo(gray);
      src.delete();
      const scale = Math.min(1, p.maxWidth / image.width);
      if (scale < 1)
        cv.resize(
          gray,
          gray,
          new cv.Size(Math.round(image.width * scale), Math.round(image.height * scale)),
          0,
          0,
          cv.INTER_AREA,
        );
      const kp = new cv.KeyPointVector();
      const des = new cv.Mat();
      const mask = new cv.Mat();
      const orb = new cv.ORB(
        featureCount(gray.cols, gray.rows, p),
        1.2,
        8,
        15,
        0,
        2,
        enumValue(cv.ORB_HARRIS_SCORE),
        31,
        10,
      );
      try {
        orb.detectAndCompute(gray, mask, kp, des);
      } finally {
        gray.delete();
        mask.delete();
        orb.delete();
      }
      const keypoints = kp.size() as number;
      const kx = new Float32Array(keypoints);
      const ky = new Float32Array(keypoints);
      for (let i = 0; i < keypoints; i++) {
        const pt = kp.get(i).pt;
        kx[i] = pt.x;
        ky[i] = pt.y;
      }
      kp.delete();
      opts.onProgress?.(0, templates.length);
      // 템플릿별 좋은 매치(템플릿 좌표 → 사진 좌표)
      const goods = new Map<number, number[]>();
      if (keypoints >= 2 && templates.length) {
        const { index, owner, start } = pooled(templates);
        const q = des.data as Uint8Array;
        for (let j = 0; j < keypoints; j++) {
          if (j % 2000 === 1999) {
            await yieldTask();
            if (opts.signal?.aborted) {
              des.delete();
              throw new AbortError();
            }
          }
          const nn = index.knn(q, j * 32, 4);
          const m0 = nn[0];
          if (!m0) continue;
          const t0 = owner[m0.row]!;
          const other = nn.find((x) => owner[x.row] !== t0)?.dist ?? Infinity;
          if (other === Infinity ? m0.dist >= 40 : m0.dist >= p.ratio * other) continue;
          const tpl = templates[t0]!;
          const local = m0.row - start[t0]!;
          let list = goods.get(t0);
          if (!list) goods.set(t0, (list = []));
          list.push(tpl.points[local * 2]!, tpl.points[local * 2 + 1]!, kx[j]!, ky[j]!);
        }
      }
      des.delete();
      const hits: MatchHit[] = [];
      for (const [ti, list] of goods) {
        const good = list.length / 4;
        if (good < p.minGoodMatches) continue;
        const a: number[] = [];
        const b: number[] = [];
        for (let j = 0; j < list.length; j += 4) {
          a.push(list[j]!, list[j + 1]!);
          b.push(list[j + 2]!, list[j + 3]!);
        }
        const hit = verifyHomography(
          cv,
          templates[ti]!.id,
          a,
          b,
          p,
          templateCenter(templates[ti]!),
        );
        if (hit) hits.push(hit);
      }
      opts.onProgress?.(templates.length, templates.length);
      const groups = groupByPosition(hits, p.groupRadius).map((g) => rescale(g, scale));
      return { groups, scale, keypoints };
    },
  };
}

const centers = new WeakMap<OrbTemplateView, [number, number]>();
/** 템플릿 특징점 범위의 중심(템플릿 그림 중심 근사) */
function templateCenter(t: OrbTemplateView): [number, number] {
  let c = centers.get(t);
  if (!c) {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (let i = 0; i < t.count; i++) {
      const x = t.points[i * 2]!;
      const y = t.points[i * 2 + 1]!;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    c = [(x0 + x1) / 2, (y0 + y1) / 2];
    centers.set(t, c);
  }
  return c;
}

/**
 * RANSAC homography 확인. center(템플릿 좌표)를 주면 결과 위치를 그 점의 투영으로 한다(inlier 평균보다 카드 중심에 가깝다).
 * 투영이 inlier 범위에서 크게 벗어나면(퇴화한 변환) inlier 평균을 쓴다.
 */
function verifyHomography(
  cv: OpenCv,
  id: string,
  a: number[],
  b: number[],
  p: MatchParams,
  center?: [number, number],
): MatchHit | null {
  const good = a.length / 2;
  const srcPts = cv.matFromArray(good, 1, cv.CV_32FC2, a);
  const dstPts = cv.matFromArray(good, 1, cv.CV_32FC2, b);
  const inliers = new cv.Mat();
  let h: OpenCv = null;
  try {
    h = cv.findHomography(srcPts, dstPts, cv.RANSAC, p.ransacReprojThreshold, inliers);
    if (!h || h.empty()) return null;
    let count = 0;
    let x = 0;
    let y = 0;
    const mask = inliers.data as Uint8Array;
    for (let j = 0; j < inliers.rows; j++) {
      if (mask[j]) {
        count++;
        x += b[j * 2]!;
        y += b[j * 2 + 1]!;
      }
    }
    const ratio = count / good;
    if (count < p.minInliers || ratio < p.minInlierRatio) return null;
    let px = x / count;
    let py = y / count;
    if (center) {
      const m = h.data64F as Float64Array;
      const w = m[6]! * center[0] + m[7]! * center[1] + m[8]!;
      if (Math.abs(w) > 1e-9) {
        const qx = (m[0]! * center[0] + m[1]! * center[1] + m[2]!) / w;
        const qy = (m[3]! * center[0] + m[4]! * center[1] + m[5]!) / w;
        let bx0 = Infinity,
          by0 = Infinity,
          bx1 = -Infinity,
          by1 = -Infinity;
        for (let j = 0; j < inliers.rows; j++) {
          if (!mask[j]) continue;
          bx0 = Math.min(bx0, b[j * 2]!);
          bx1 = Math.max(bx1, b[j * 2]!);
          by0 = Math.min(by0, b[j * 2 + 1]!);
          by1 = Math.max(by1, b[j * 2 + 1]!);
        }
        const mx = Math.max(20, (bx1 - bx0) * 0.5);
        const my = Math.max(20, (by1 - by0) * 0.5);
        if (qx > bx0 - mx && qx < bx1 + mx && qy > by0 - my && qy < by1 + my) {
          px = qx;
          py = qy;
        }
      }
    }
    return { id, count, ratio, x: px, y: py };
  } finally {
    srcPts.delete();
    dstPts.delete();
    inliers.delete();
    h?.delete();
  }
}
