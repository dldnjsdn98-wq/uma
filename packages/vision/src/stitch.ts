/**
 * 연속 스크롤 스크린샷 이어붙이기(RCP 엔진, FAC-03 공용).
 *
 * 현행의 두 구현(영수증 640px + 원본 정밀 / 인자 320px 비례 환산)을 하나로 합쳤다:
 *  1) 자른 목록 영역을 폭 640 회색조로 샘플링
 *  2) 모든 순서쌍에 세로 시프트 매칭 → 유향 간선 → 해밀턴 경로가 정확히 하나일 때만 순서 확정
 *  3) 인접 쌍을 정방향·역방향으로 재검사(반대 순서·반복 무늬 진단)
 *  4) 앞 사진의 원본 폭으로 다시 샘플링해 예상 위치 ±5px에서 정밀 매칭 → 다음 사진에서 잘라 낼 원본 높이
 *  5) 같은 폭이면 첫 사진의 위(헤더)·마지막 사진의 아래(푸터)를 한 번씩 유지하고, 높이 16000·2400만 화소 이하로 합성
 * 픽셀 비교만 하며 글자를 읽지 않는다.
 */
import {
  cropRect,
  resampleRegion,
  type CropPercent,
  type GrayImage,
  type Rect,
  type RgbaImage,
} from './image.ts';

/** 시프트 매칭 결과 */
export type OverlapMatch =
  | { ok: true; shift: number; overlap: number; error: number }
  | { ok: false; reason: 'width' | 'no-overlap' | 'ambiguous' | 'reverse' };

export interface ShiftRange {
  min?: number;
  max?: number;
}

/**
 * a(위) 아래쪽과 b(아래) 위쪽이 겹치는 세로 시프트를 찾는다: a[y + shift] ≈ b[y].
 * - 가장자리(10%·94%)와 2열 목록 사이(46~60%)는 보지 않는다(고정 UI·열 간격).
 * - 수평 기울기 24 이상인 에지 픽셀만 비교한다(평평한 배경의 거짓 일치 방지).
 * - 평균 오차 18 초과면 겹침 없음, 6px 넘게 떨어진 다른 시프트가 비슷하게 맞으면 모호(반복 무늬).
 */
export function matchOverlap(a: GrayImage, b: GrayImage, range?: ShiftRange): OverlapMatch {
  if (a.width !== b.width) return { ok: false, reason: 'width' };
  const w = a.width;
  const minOverlap = Math.max(40, Math.ceil(Math.min(a.height, b.height) * 0.2));
  const from = range?.min ?? 24;
  const to = Math.min(a.height - minOverlap, range?.max ?? Infinity);
  const xs: number[] = [];
  for (let x = 3; x < w - 3; x += 2) {
    if (x < w * 0.1 || (x > w * 0.46 && x < w * 0.6) || x > w * 0.94) continue;
    xs.push(x);
  }
  const ad = a.data;
  const bd = b.data;
  const scores: { shift: number; overlap: number; error: number }[] = [];
  for (let shift = from; shift <= to; shift++) {
    const overlap = Math.min(a.height - shift, b.height);
    if (overlap >= b.height - 24) continue; // 스크롤이 거의 없음
    let error = 0;
    let count = 0;
    let rows = 0;
    const bands = [0, 0, 0, 0];
    for (let y = 1; y < overlap - 1; y += 2) {
      let used = false;
      const ar = (y + shift) * w;
      const br = y * w;
      for (const x of xs) {
        const ai = ar + x;
        const bi = br + x;
        const ga = Math.abs(ad[ai + 1]! - ad[ai - 1]!);
        const gb = Math.abs(bd[bi + 1]! - bd[bi - 1]!);
        if (ga < 24 && gb < 24) continue;
        error += Math.abs(ad[ai]! - bd[bi]!);
        count++;
        bands[Math.min(3, Math.floor((y / overlap) * 4))]!++;
        used = true;
      }
      if (used) rows++;
    }
    if (count < overlap * w * 0.004) continue;
    if (bands.filter((n) => n >= count * 0.08).length < 3) continue;
    if (rows < overlap * 0.08) continue;
    scores.push({ shift, overlap, error: error / count });
  }
  scores.sort((x, y) => x.error - y.error);
  const best = scores[0];
  if (!best || best.error > 18) return { ok: false, reason: 'no-overlap' };
  const alt = scores.find((s) => Math.abs(s.shift - best.shift) > 6);
  if (alt && alt.error < Math.max(24, best.error * 1.8)) return { ok: false, reason: 'ambiguous' };
  return { ok: true, ...best };
}

/** 정방향만 맞아야 성공. 양쪽 다 맞으면 모호, 역방향만 맞으면 반대 순서 */
export function checkSequencePair(a: GrayImage, b: GrayImage): OverlapMatch {
  const forward = matchOverlap(a, b);
  const reverse = matchOverlap(b, a);
  if (forward.ok && reverse.ok) return { ok: false, reason: 'ambiguous' };
  if (forward.ok) return forward;
  if (reverse.ok) return { ok: false, reason: 'reverse' };
  return forward;
}

export interface Duplicate {
  index: number;
  sameAs: number;
}

export type OrderResult =
  | {
      ok: true;
      order: number[];
      /** matches[i] = order[i] → order[i+1] */
      matches: { shift: number; overlap: number; error: number }[];
      duplicates: Duplicate[];
    }
  | {
      ok: false;
      code: 'too-few' | 'too-many' | 'no-path' | 'multiple-paths';
      unconnected?: number[];
      duplicates: Duplicate[];
    };

/** 같은 크기이고 3픽셀 간격 평균 절대차 0.5 미만이면 같은 사진 */
function sameImage(s: GrayImage, t: GrayImage): boolean {
  if (s.width !== t.width || s.height !== t.height) return false;
  let err = 0;
  for (let k = 0; k < s.data.length; k += 3) err += Math.abs(s.data[k]! - t.data[k]!);
  return err / (s.data.length / 3) < 0.5;
}

/** 중복 제거 → 전체 순서쌍 매칭 → 유일한 해밀턴 경로 */
export function orderScreens(samples: readonly GrayImage[], maxImages = 10): OrderResult {
  const unique: number[] = [];
  const duplicates: Duplicate[] = [];
  samples.forEach((s, i) => {
    const same = unique.find((j) => sameImage(s, samples[j]!));
    if (same !== undefined) duplicates.push({ index: i, sameAs: same });
    else unique.push(i);
  });
  if (unique.length < 2) return { ok: false, code: 'too-few', duplicates };
  if (unique.length > maxImages) return { ok: false, code: 'too-many', duplicates };

  const edges = new Map<string, { shift: number; overlap: number; error: number }>();
  for (const a of unique)
    for (const b of unique) {
      if (a === b) continue;
      const m = matchOverlap(samples[a]!, samples[b]!);
      if (m.ok) edges.set(`${a},${b}`, { shift: m.shift, overlap: m.overlap, error: m.error });
    }

  const paths: number[][] = [];
  const walk = (path: number[]) => {
    if (paths.length > 1) return;
    if (path.length === unique.length) {
      paths.push(path);
      return;
    }
    for (const next of unique)
      if (!path.includes(next) && edges.has(`${path.at(-1)},${next}`)) walk([...path, next]);
  };
  for (const i of unique) {
    walk([i]);
    if (paths.length > 1) break;
  }
  if (paths.length !== 1) {
    const isolated = unique.filter(
      (i) => !unique.some((j) => edges.has(`${i},${j}`) || edges.has(`${j},${i}`)),
    );
    return {
      ok: false,
      code: paths.length ? 'multiple-paths' : 'no-path',
      unconnected: isolated.length ? isolated : unique,
      duplicates,
    };
  }
  const order = paths[0]!;
  return {
    ok: true,
    order,
    matches: order.slice(1).map((b, i) => edges.get(`${order[i]},${b}`)!),
    duplicates,
  };
}

// ── 샘플링 ─────────────────────────────────────────────

export interface StitchInput {
  image: RgbaImage;
  crop: CropPercent;
}

/** 샘플 + 원본 좌표 */
export interface ScreenSample extends GrayImage {
  /** 원본에서 자른 영역 */
  source: Rect;
}

export type SampleError = 'region-small' | 'width-small';

/** 자른 영역을 폭 width의 회색조로 샘플링한다(축소는 면적 평균). */
export function sampleScreen(input: StitchInput, width: number): ScreenSample | SampleError {
  const { image } = input;
  const r = cropRect(image.width, image.height, input.crop);
  if (r.height < 100) return 'region-small';
  if (r.width < 100) return 'width-small';
  const h = Math.round((r.height * width) / r.width);
  // 자른 영역만 회색조로 바꾼 뒤 리샘플
  const gray = new Uint8Array(r.width * r.height);
  const d = image.data;
  for (let y = 0; y < r.height; y++) {
    let o = ((r.y + y) * image.width + r.x) * 4;
    const row = y * r.width;
    for (let x = 0; x < r.width; x++, o += 4)
      gray[row + x] = Math.round(d[o]! * 0.299 + d[o + 1]! * 0.587 + d[o + 2]! * 0.114);
  }
  const data = resampleRegion(
    { width: r.width, data: gray },
    1,
    { x: 0, y: 0, width: r.width, height: r.height },
    width,
    h,
  );
  return { width, height: h, data: new Uint8Array(data.buffer), source: r };
}

// ── 계획·합성 ──────────────────────────────────────────

export interface StitchOptions {
  /** 순서 찾기 샘플 폭(기본 640) */
  sampleWidth?: number;
  /** 정밀 매칭 범위(±px, 기본 5) */
  refineRadius?: number;
  /** 출력 폭 상한(기본 1080) */
  maxWidth?: number;
  /** 출력 높이 상한(기본 16000) */
  maxHeight?: number;
  /** 출력 화소 상한(기본 2400만) */
  maxPixels?: number;
  /** 한 번에 처리할 고유 사진 수 상한(기본 10) */
  maxImages?: number;
  /**
   * 수동 순서(입력 index, 위→아래). 주면 자동 순서 찾기·같은 사진 제외를 건너뛰고 이 순서로 잇는다.
   * 빠진 index는 합성에 쓰지 않는다. 이음매마다 정방향 겹침만 찾는다.
   */
  order?: readonly number[];
  /**
   * 수동 겹침 보정(`order`와 함께만 쓴다). k번째 이음매(order[k] → order[k+1])에서
   * 아래 사진 목록 영역 위쪽을 잘라 낼 원본 픽셀 높이. null·undefined면 자동으로 찾는다.
   */
  cuts?: readonly (number | null | undefined)[];
}

/** 합성 그리기 한 단계: 원본 사진 index의 src 사각형을 출력 dst로 */
export interface StitchDraw {
  index: number;
  src: Rect;
  dst: Rect;
}

export interface StitchSeam {
  /** 위 사진, 아래 사진(입력 index) */
  from: number;
  to: number;
  /** 샘플 기준 시프트·겹침 */
  shift: number;
  overlap: number;
  error: number;
  /** 아래 사진에서 잘라 낸 원본 픽셀 높이 */
  cut: number;
  /** 수동 보정 값(`opts.cuts`)을 썼으면 true. 이때 shift·overlap은 cut에서 환산한 값, error는 0 */
  manual?: boolean;
}

export interface StitchPlan {
  ok: true;
  /** 위→아래 입력 index(같은 사진은 빠짐) */
  order: number[];
  duplicates: Duplicate[];
  seams: StitchSeam[];
  /** 모든 사진의 원본 폭이 같으면 헤더·푸터와 전체 폭을 유지 */
  preserve: boolean;
  width: number;
  height: number;
  draws: StitchDraw[];
  /** 합성본 안에서 목록이 차지하는 영역(%). 인식기로 넘길 때 쓴다 */
  resultCrop: Required<CropPercent>;
}

export type StitchErrorCode =
  | SampleError
  | 'too-few'
  | 'too-many'
  | 'no-path'
  | 'multiple-paths'
  | 'reverse'
  | 'ambiguous'
  | 'no-overlap'
  | 'refine-failed';

export interface StitchFailure {
  ok: false;
  code: StitchErrorCode;
  /** 실패한 사진(입력 index) */
  images?: number[];
  duplicates?: Duplicate[];
}

/** 오류 코드 → 기본 한국어 문구(화면에서 바꿔 써도 된다) */
export const STITCH_ERROR_MESSAGES: Record<StitchErrorCode, string> = {
  'region-small': '목록 영역이 너무 작습니다. 자르기를 조절하세요.',
  'width-small': '목록 너비가 너무 작습니다.',
  'too-few': '서로 다른 연속 사진이 2장 이상 필요합니다.',
  'too-many': '한 번에 최대 10장까지 처리합니다.',
  'no-path': '모든 사진을 잇는 공통 구간이 없습니다.',
  'multiple-paths': '연결 순서가 여러 개여서 확정할 수 없습니다.',
  reverse: '촬영 순서가 반대인 것으로 보입니다.',
  ambiguous: '반복 무늬 때문에 연결 위치를 확정할 수 없습니다.',
  'no-overlap': '충분한 공통 내용을 찾지 못했습니다.',
  'refine-failed': '원본 해상도에서 겹침을 확정하지 못했습니다.',
};

/** 순서·겹침·합성 배치를 계산한다(픽셀은 그리지 않음). */
export function planStitch(
  inputs: readonly StitchInput[],
  opts: StitchOptions = {},
): StitchPlan | StitchFailure {
  const sampleWidth = opts.sampleWidth ?? 640;
  const samples: ScreenSample[] = [];
  for (let i = 0; i < inputs.length; i++) {
    const s = sampleScreen(inputs[i]!, sampleWidth);
    if (typeof s === 'string') return { ok: false, code: s, images: [i] };
    samples.push(s);
  }
  if (opts.order) return planManual(inputs, samples, opts.order, opts);
  const ordered = orderScreens(samples, opts.maxImages ?? 10);
  if (!ordered.ok) {
    return {
      ok: false,
      code: ordered.code,
      images: ordered.unconnected,
      duplicates: ordered.duplicates,
    };
  }
  const order = ordered.order;
  const seams: StitchSeam[] = [];
  for (let k = 1; k < order.length; k++) {
    const ia = order[k - 1]!;
    const ib = order[k]!;
    const pair = checkSequencePair(samples[ia]!, samples[ib]!);
    if (!pair.ok) {
      const code = pair.reason === 'width' ? 'no-overlap' : pair.reason;
      return { ok: false, code, images: [ia, ib], duplicates: ordered.duplicates };
    }
    const seam = refineSeam(inputs, samples, ia, ib, pair, opts);
    if (!seam)
      return {
        ok: false,
        code: 'refine-failed',
        images: [ia, ib],
        duplicates: ordered.duplicates,
      };
    seams.push(seam);
  }
  return layout(inputs, samples, order, seams, ordered.duplicates, opts);
}

/** 정밀: 위 사진의 원본 폭으로 다시 샘플링해 예상 위치 ±radius에서 다시 맞춘다 */
function refineSeam(
  inputs: readonly StitchInput[],
  samples: readonly ScreenSample[],
  ia: number,
  ib: number,
  pair: { shift: number; overlap: number; error: number },
  opts: StitchOptions,
): StitchSeam | null {
  const sampleWidth = opts.sampleWidth ?? 640;
  const radius = opts.refineRadius ?? 5;
  const wa = samples[ia]!.source.width;
  const na = sampleScreen(inputs[ia]!, wa) as ScreenSample;
  const nb = sampleScreen(inputs[ib]!, wa) as ScreenSample;
  const center = (pair.shift * wa) / sampleWidth;
  const precise = matchOverlap(na, nb, {
    min: Math.max(24, Math.floor(center) - radius),
    max: Math.ceil(center) + radius,
  });
  if (!precise.ok) return null;
  return {
    from: ia,
    to: ib,
    shift: pair.shift,
    overlap: pair.overlap,
    error: pair.error,
    cut: Math.round((precise.overlap / nb.height) * nb.source.height),
  };
}

/** 수동 순서: 이음매마다 보정 값이 있으면 그대로, 없으면 정방향 겹침을 찾는다 */
function planManual(
  inputs: readonly StitchInput[],
  samples: readonly ScreenSample[],
  order: readonly number[],
  opts: StitchOptions,
): StitchPlan | StitchFailure {
  if (new Set(order).size !== order.length || order.some((i) => !samples[i]))
    throw new RangeError(`잘못된 수동 순서: ${order.join(',')}`);
  if (order.length < 2) return { ok: false, code: 'too-few', images: [...order] };
  if (order.length > (opts.maxImages ?? 10))
    return { ok: false, code: 'too-many', images: [...order] };
  const seams: StitchSeam[] = [];
  for (let k = 1; k < order.length; k++) {
    const ia = order[k - 1]!;
    const ib = order[k]!;
    const a = samples[ia]!;
    const b = samples[ib]!;
    const manual = opts.cuts?.[k - 1];
    if (typeof manual === 'number' && Number.isFinite(manual)) {
      const cut = Math.max(0, Math.min(b.source.height - 1, Math.round(manual)));
      const overlap = Math.round((cut / b.source.height) * b.height);
      seams.push({
        from: ia,
        to: ib,
        shift: a.height - overlap,
        overlap,
        error: 0,
        cut,
        manual: true,
      });
      continue;
    }
    const m = matchOverlap(a, b);
    if (!m.ok) {
      const code = m.reason === 'width' ? 'no-overlap' : m.reason;
      return { ok: false, code, images: [ia, ib], duplicates: [] };
    }
    const seam = refineSeam(inputs, samples, ia, ib, m, opts);
    if (!seam) return { ok: false, code: 'refine-failed', images: [ia, ib], duplicates: [] };
    seams.push(seam);
  }
  return layout(inputs, samples, [...order], seams, [], opts);
}

function layout(
  inputs: readonly StitchInput[],
  samples: readonly ScreenSample[],
  order: number[],
  seams: StitchSeam[],
  duplicates: Duplicate[],
  opts: StitchOptions,
): StitchPlan {
  const img = (i: number) => inputs[order[i]!]!.image;
  const src = (i: number) => samples[order[i]!]!.source;
  const n = order.length;
  const preserve = order.every((i) => inputs[i]!.image.width === img(0).width);
  const maxWidth = opts.maxWidth ?? 1080;
  const width = Math.min(
    maxWidth,
    preserve ? img(0).width : Math.min(...order.map((i) => samples[i]!.source.width)),
  );
  const strips = order.map((_, k) => {
    const s = src(k);
    const cut = k ? seams[k - 1]!.cut : 0;
    return { sx: s.x, sy: s.y + cut, sw: s.width, sh: s.height - cut };
  });
  const heights = strips.map((s, k) =>
    Math.round((s.sh * width) / (preserve ? img(k).width : s.sw)),
  );
  const top = preserve ? (src(0).y * width) / img(0).width : 0;
  const lastSrc = src(n - 1);
  const bottom = preserve
    ? ((img(n - 1).height - lastSrc.y - lastSrc.height) * width) / img(n - 1).width
    : 0;
  const total = Math.round(top + bottom + heights.reduce((a, b) => a + b, 0));
  const scale = Math.min(
    1,
    (opts.maxHeight ?? 16000) / total,
    Math.sqrt((opts.maxPixels ?? 24_000_000) / (width * total)),
  );
  const outW = Math.round(width * scale);
  const outH = Math.round(total * scale);

  const draws: StitchDraw[] = [];
  let y = Math.round(top * scale);
  if (preserve && y > 0)
    draws.push({
      index: order[0]!,
      src: { x: 0, y: 0, width: img(0).width, height: src(0).y },
      dst: { x: 0, y: 0, width: outW, height: y },
    });
  let acc = top;
  strips.forEach((s, k) => {
    acc += heights[k]!;
    const end = Math.round(acc * scale);
    draws.push({
      index: order[k]!,
      src: preserve
        ? { x: 0, y: s.sy, width: img(k).width, height: s.sh }
        : { x: s.sx, y: s.sy, width: s.sw, height: s.sh },
      dst: { x: 0, y, width: outW, height: end - y },
    });
    y = end;
  });
  if (preserve && outH > y) {
    const last = img(n - 1);
    const sy = lastSrc.y + lastSrc.height;
    draws.push({
      index: order[n - 1]!,
      src: { x: 0, y: sy, width: last.width, height: last.height - sy },
      dst: { x: 0, y, width: outW, height: outH - y },
    });
  }
  const first = img(0);
  const s0 = src(0);
  const resultCrop = preserve
    ? {
        top: (top / total) * 100,
        bottom: (bottom / total) * 100,
        left: (s0.x / first.width) * 100,
        right: ((first.width - s0.x - s0.width) / first.width) * 100,
      }
    : { top: 0, bottom: 0, left: 0, right: 0 };
  return {
    ok: true,
    order,
    duplicates,
    seams,
    preserve,
    width: outW,
    height: outH,
    draws,
    resultCrop,
  };
}

/** 계획대로 픽셀을 그린다(크기가 같으면 그대로 복사, 다르면 리샘플). */
export function renderStitch(plan: StitchPlan, images: readonly RgbaImage[]): RgbaImage {
  const out = new Uint8ClampedArray(plan.width * plan.height * 4);
  for (const d of plan.draws) {
    if (d.dst.height <= 0 || d.src.height <= 0) continue;
    const img = images[d.index]!;
    const px = resampleRegion(img, 4, d.src, d.dst.width, d.dst.height);
    out.set(px, d.dst.y * plan.width * 4);
  }
  return { width: plan.width, height: plan.height, data: out };
}

export type StitchResult = (StitchPlan & { image: RgbaImage }) | StitchFailure;

/** 계획 + 합성 */
export function stitch(inputs: readonly StitchInput[], opts?: StitchOptions): StitchResult {
  const plan = planStitch(inputs, opts);
  if (!plan.ok) return plan;
  return {
    ...plan,
    image: renderStitch(
      plan,
      inputs.map((i) => i.image),
    ),
  };
}
