/**
 * 게임 화면 판별(CAP-01·02): 게임 영역 자동 자르기, 화면 프로필 고르기, 화면 종류 판별.
 * 순수 계산이다(DOM 없음). 프로필은 @uma/schema/capture의 데이터 형식을 쓴다.
 */
import type {
  NormRect,
  ScreenKind,
  ScreenLayout,
  ScreenProbe,
  ScreenProfile,
} from '@uma/schema/capture';
import type { Rect, RgbaImage } from './image.ts';

export interface RegionStats {
  /** 평균 RGB */
  mean: [number, number, number];
  /** 회색조 표준편차 */
  std: number;
}

/** 사각형 영역 평균색·회색조 표준편차. 큰 영역은 격자로 표본을 뽑는다(최대 약 4천 점). */
export function regionStats(img: RgbaImage, r: Rect): RegionStats {
  const x0 = Math.max(0, Math.floor(r.x));
  const y0 = Math.max(0, Math.floor(r.y));
  const x1 = Math.min(img.width, Math.ceil(r.x + r.width));
  const y1 = Math.min(img.height, Math.ceil(r.y + r.height));
  const w = x1 - x0;
  const h = y1 - y0;
  if (w <= 0 || h <= 0) return { mean: [0, 0, 0], std: 0 };
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 4000)));
  let n = 0;
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let sl = 0;
  let sl2 = 0;
  const d = img.data;
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const o = (y * img.width + x) * 4;
      const R = d[o]!;
      const G = d[o + 1]!;
      const B = d[o + 2]!;
      sr += R;
      sg += G;
      sb += B;
      const l = R * 0.299 + G * 0.587 + B * 0.114;
      sl += l;
      sl2 += l * l;
      n++;
    }
  }
  const ml = sl / n;
  return {
    mean: [sr / n, sg / n, sb / n],
    std: Math.sqrt(Math.max(0, sl2 / n - ml * ml)),
  };
}

/** 정규화 사각형 → 영역(area) 안 픽셀 사각형 */
export function normRect(n: NormRect | readonly number[], area: Rect): Rect {
  const [x, y, w, h] = n as [number, number, number, number];
  return {
    x: Math.round(area.x + x * area.width),
    y: Math.round(area.y + y * area.height),
    width: Math.max(1, Math.round(w * area.width)),
    height: Math.max(1, Math.round(h * area.height)),
  };
}

/** 채널별 최대 차 */
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export const colorDistance = (a: readonly number[], b: readonly number[]): number =>
  Math.max(Math.abs(a[0]! - b[0]!), Math.abs(a[1]! - b[1]!), Math.abs(a[2]! - b[2]!));

/**
 * 그림 안 가로 색 띠의 맨 윗줄(없으면 null): 줄마다 color에서 tolerance(채널별 최대 차) 안인 픽셀 비율이
 * minFraction 이상인 줄이 minRows줄 이상 이어지는 첫 구간.
 */
export function findColorBand(
  img: { width: number; height: number; data: ArrayLike<number> },
  color: readonly number[],
  tolerance = 40,
  minFraction = 0.6,
  minRows = 2,
): number | null {
  let run = 0;
  for (let y = 0; y < img.height; y++) {
    let n = 0;
    for (let x = 0; x < img.width; x++) {
      const o = (y * img.width + x) * 4;
      if (colorDistance([img.data[o]!, img.data[o + 1]!, img.data[o + 2]!], color) <= tolerance)
        n++;
    }
    run = n >= img.width * minFraction ? run + 1 : 0;
    if (run >= minRows) return y - minRows + 1;
  }
  return null;
}

const isBorderLine = (stats: RegionStats) => stats.std < 8 && Math.max(...stats.mean) < 40;

/**
 * 게임 영역 자동 자르기: 가장자리의 어둡고 평평한 줄(검은 여백·에뮬레이터 테두리)을 걷어 낸다.
 * 걷어 낼 것이 없으면 전체. 남은 영역이 너무 작으면(20% 미만) 전체를 돌려준다.
 */
export function detectGameArea(img: RgbaImage): Rect {
  const { width: W, height: H } = img;
  const row = (y: number) => regionStats(img, { x: 0, y, width: W, height: 1 });
  const col = (x: number) => regionStats(img, { x, y: 0, width: 1, height: H });
  const scan = (n: number, at: (i: number) => RegionStats, fromEnd: boolean) => {
    // 2px 간격으로 훑고, 경계 근처는 1px 단위로 되짚는다
    let i = 0;
    while (i < n / 2 && isBorderLine(at(fromEnd ? n - 1 - i : i))) i += 2;
    while (i > 0 && !isBorderLine(at(fromEnd ? n - i : i - 1))) i--;
    return i;
  };
  const top = scan(H, row, false);
  const bottom = scan(H, row, true);
  const left = scan(W, col, false);
  const right = scan(W, col, true);
  const r = { x: left, y: top, width: W - left - right, height: H - top - bottom };
  if (r.width < W * 0.2 || r.height < H * 0.2) return { x: 0, y: 0, width: W, height: H };
  return r;
}

/** 게임 영역 비율에 맞는 프로필(허용 오차 안에서 가장 가까운 것). 없으면 null */
export function selectProfile(
  profiles: readonly ScreenProfile[],
  width: number,
  height: number,
): ScreenProfile | null {
  const aspect = width / height;
  let best: ScreenProfile | null = null;
  let bestDiff = Infinity;
  for (const p of profiles) {
    const diff = Math.abs(p.aspect - aspect);
    if (diff <= p.tolerance && diff < bestDiff) {
      best = p;
      bestDiff = diff;
    }
  }
  return best;
}

/** 두 사각형이 겹치는가(조금이라도) */
export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

export function probeMatches(img: RgbaImage, area: Rect, probe: ScreenProbe): boolean {
  const s = regionStats(img, normRect(probe.at, area));
  if (probe.color && colorDistance(s.mean, probe.color) > tolerance(probe)) return false;
  if (probe.texture?.min != null && s.std < probe.texture.min) return false;
  if (probe.texture?.max != null && s.std > probe.texture.max) return false;
  return true;
}

export interface Classification {
  kind: ScreenKind;
  layout: ScreenLayout | null;
  /** 판정 점수(탐침 수 × 1000 + 제자리에서 맞은 탐침 수). 'other'면 0. 게임 영역 후보끼리 겨룰 때 쓴다 */
  score?: number;
  /** 'other'일 때만: 앱 오버레이가 가르는 자리를 가려 정하지 못한 화면 종류들 */
  blocked?: ScreenKind[];
  /** 'other'이고 앱 오버레이가 있을 때만: 가리지 않은 탐침은 모두 맞은 화면 종류들(하나만 맞은 것도) */
  partial?: ScreenKind[];
  /** 'other'이고 앱 오버레이가 있을 때만: 가리지 않은 탐침이 틀려 아닌 것이 분명한 화면 종류들 */
  ruledOut?: ScreenKind[];
}

/** 판정 진단(개발용): 화면 후보 하나의 탐침 결과 */
export interface ScreenCandidate {
  kind: ScreenKind;
  /** 'override' = 그 비율 프로필의 예외 화면, 'base' = 기준점 모델로 옮긴 화면(또는 기준점 모델이 없는 프로필) */
  origin: 'override' | 'base';
  hits: number;
  total: number;
  /** 맞지 않은 탐침: 번호(1부터)·기대 색·실제 평균색(탐침 자리, 주변 탐색 전) */
  misses: {
    index: number;
    want: [number, number, number] | null;
    got: [number, number, number];
    /** 앱 오버레이가 가린 탐침: 판정에서는 틀린 것이 아니라 모르는 것이다 */
    hidden?: true;
  }[];
}

/**
 * 개발용 진단: 프로필의 모든 화면 후보를 끝까지 평가해 탐침 몇 개 중 몇 개가 맞았는지와 안 맞은 탐침의 색을 돌려준다
 * (맞은 비율 → 탐침 수 순). 판정과 같은 주변 탐색을 쓴다. 비용이 커서 진단을 켰을 때만 부른다.
 */
export function explainScreen(
  img: RgbaImage,
  area: Rect,
  profile: ScreenProfile | null,
  opts: {
    search?: ProbeSearch | false;
    isOverride?: (l: ScreenLayout) => boolean;
    occluded?: readonly Rect[];
  } = {},
): ScreenCandidate[] {
  if (!profile) return [];
  const search = opts.search === undefined ? DEFAULT_PROBE_SEARCH : opts.search;
  const out: ScreenCandidate[] = profile.screens.map((layout) => {
    const misses: ScreenCandidate['misses'] = [];
    layout.probes.forEach((p, i) => {
      const ok = search
        ? searchProbe(img, area, p, probeMatches, search) !== null
        : probeMatches(img, area, p);
      if (ok) return;
      const m = regionStats(img, normRect(p.at, area)).mean;
      misses.push({
        index: i + 1,
        want: p.color ? [p.color[0], p.color[1], p.color[2]] : null,
        got: [Math.round(m[0]), Math.round(m[1]), Math.round(m[2])],
        ...(opts.occluded?.some((o) => overlaps(normRect(p.at, area), o)) && {
          hidden: true as const,
        }),
      });
    });
    return {
      kind: layout.kind,
      origin: opts.isOverride?.(layout) ? 'override' : 'base',
      hits: layout.probes.length - misses.length,
      total: layout.probes.length,
      misses,
    };
  });
  return out.sort((a, b) => b.hits / b.total - a.hits / a.total || b.total - a.total);
}

/** 이보다 넓은(폭 비율) 색 탐침은 일부만 가렸을 때 보이는 부분으로 본다. 작은 탐침은 조금만 가려도 모르는 것으로 둔다 */
const WIDE_PROBE = 0.5;
/** 넓은 탐침에서 이만큼은 보여야 본다. 태블릿 첫 자리의 패널은 대화상자 양옆을 약 4% 남긴다 */
const MIN_SEEN = 0.03;
/** 패널 테두리가 번진 픽셀은 가린 것으로 친다(px) */
const COVER_EDGE = 1;

/** 넓은 색 탐침에서 오버레이가 가리지 않은 픽셀의 평균과 기대 색의 차. 넓은 색 탐침이 아니거나 보이는 곳이 너무 적으면 null */
function seenPartDistance(
  img: RgbaImage,
  area: Rect,
  probe: ScreenProbe,
  occluded: readonly Rect[],
): number | null {
  if (!probe.color || probe.texture || probe.at[2] < WIDE_PROBE) return null;
  const r = normRect(probe.at, area);
  const sum = [0, 0, 0];
  let n = 0;
  for (let y = Math.max(0, r.y); y < Math.min(img.height, r.y + r.height); y++)
    for (let x = Math.max(0, r.x); x < Math.min(img.width, r.x + r.width); x++) {
      const near = {
        x: x - COVER_EDGE,
        y: y - COVER_EDGE,
        width: 1 + 2 * COVER_EDGE,
        height: 1 + 2 * COVER_EDGE,
      };
      if (occluded.some((o) => overlaps(near, o))) continue;
      const i = (y * img.width + x) * 4;
      for (let c = 0; c < 3; c++) sum[c]! += img.data[i + c]!;
      n++;
    }
  if (n < r.width * r.height * MIN_SEEN) return null;
  return colorDistance(
    sum.map((v) => v / n),
    probe.color,
  );
}

type ProbeMatch = (img: RgbaImage, area: Rect, probe: ScreenProbe) => boolean;

const tolerance = (p: ScreenProbe) => p.tolerance ?? 36;

/** 가린 부분을 빼고 보는 탐침 맞춤 */
const matchAround =
  (occluded: readonly Rect[]): ProbeMatch =>
  (img, area, p) => {
    if (!occluded.some((o) => overlaps(normRect(p.at, area), o))) return probeMatches(img, area, p);
    const d = seenPartDistance(img, area, p, occluded);
    return d !== null && d <= tolerance(p);
  };

interface ProbeView {
  seen: readonly ScreenProbe[];
  hidden: readonly ScreenProbe[];
  /** 가린 넓은 탐침의 남은 부분이 기대 색과 뚜렷이 다르다: 직전에 보던 화면이라도 잇지 않는다 */
  doubt: boolean;
}

/**
 * 탐침을 보이는 것과 앱 오버레이에 가린 것으로 나눈다. 넓은 탐침은 남은 부분이 맞으면 보이는 것으로 치고,
 * 맞지 않으면 틀린 것이 아니라 모르는 것으로 둔다. 남은 탐침이 너무 적으면(2개 미만 또는 절반 미만) null:
 * 이 화면으로 정하지 않는다.
 */
function viewProbes(
  img: RgbaImage,
  area: Rect,
  all: readonly ScreenProbe[],
  occluded: readonly Rect[],
): ProbeView | null {
  if (!occluded.length) return { seen: all, hidden: [], doubt: false };
  const match = matchAround(occluded);
  const seen: ScreenProbe[] = [];
  const hidden: ScreenProbe[] = [];
  for (const p of all) {
    const free = !occluded.some((o) => overlaps(normRect(p.at, area), o));
    (free || match(img, area, p) ? seen : hidden).push(p);
  }
  if (hidden.length && (seen.length < 2 || seen.length * 2 < all.length)) return null;
  const doubt = hidden.some(
    (p) => (seenPartDistance(img, area, p, occluded) ?? 0) > tolerance(p) * 2,
  );
  return { seen, hidden, doubt };
}

/** 이긴 화면에만 있는 탐침이 이만큼 보이고 다 맞으면, 다른 화면은 가려서 우연히 남은 것으로 본다 */
const OWN_PROBES = 2;

/**
 * 가린 탐침 중에 두 화면이 함께 쓰지 않는 것이 있는가: 있으면 보이는 것만으로 둘을 가를 수 없다.
 * a(이긴 화면)에만 있는 자리가 충분히 보이면 가른 것이다
 */
function splitByHidden(a: Match, b: Match): boolean {
  const key = (p: ScreenProbe) => JSON.stringify([p.at, p.color, p.texture]);
  const others = new Set(b.layout.probes.map(key));
  if (a.seen.filter((p) => !others.has(key(p))).length >= OWN_PROBES) return false;
  const missing = (from: Match, other: Match) => {
    const shared = new Set(other.layout.probes.map(key));
    return from.hidden.some((p) => !shared.has(key(p)));
  };
  return missing(a, b) || missing(b, a);
}

/** 보이는 탐침이 모두 맞은 화면 */
interface Match {
  layout: ScreenLayout;
  score: number;
  seen: readonly ScreenProbe[];
  hidden: readonly ScreenProbe[];
  doubt: boolean;
}

/** 탐침이 모두 맞으면 제자리에서 맞은 수, 하나라도 틀리면 null */
function countExactProbes(
  img: RgbaImage,
  area: Rect,
  probes: readonly ScreenProbe[],
  search: ProbeSearch | false,
  match: ProbeMatch,
): number | null {
  let exact = 0;
  for (const p of probes) {
    if (!search) {
      if (!match(img, area, p)) return null;
      exact++;
      continue;
    }
    const hit = searchProbe(img, area, p, match, search);
    if (!hit) return null;
    if (hit.dx === 0 && hit.dy === 0) exact++;
  }
  return exact;
}

/** 가려서 정하지 못한 프레임에서 가리지 않은 탐침만으로 알 수 있는 것. 탐침이 모두 가린 종류는 어느 쪽에도 없다 */
function judgeFree(
  img: RgbaImage,
  area: Rect,
  profile: ScreenProfile,
  occluded: readonly Rect[],
  search: ProbeSearch | false,
): Pick<Classification, 'partial' | 'ruledOut'> {
  const match = matchAround(occluded);
  const partial = new Set<ScreenKind>();
  /** 틀린 탐침이 보이지 않는 레이아웃이 있는 종류 */
  const open = new Set<ScreenKind>();
  for (const { kind, probes } of profile.screens) {
    if (kind === 'other' || partial.has(kind)) continue;
    const free = probes.filter((p) => !occluded.some((o) => overlaps(normRect(p.at, area), o)));
    if (countExactProbes(img, area, free, search, match) === null) continue;
    open.add(kind);
    if (free.length && free.length < probes.length) partial.add(kind);
  }
  const ruledOut = new Set(profile.screens.map((s) => s.kind).filter((k) => !open.has(k)));
  ruledOut.delete('other');
  return {
    ...(partial.size && { partial: [...partial] }),
    ...(ruledOut.size && { ruledOut: [...ruledOut] }),
  };
}

/**
 * 화면 종류 판별: 탐침이 모두 맞는(주변 탐색 포함) 레이아웃 중
 * 1) 탐침이 가장 많은(가장 구체적인) 것, 2) 같으면 제자리에서 맞은 탐침이 많은 것, 3) 그래도 같으면 앞의 것.
 * 같은 화면 종류의 예외 레이아웃(화면비별 추정치)과 기준점 레이아웃이 함께 있을 때, 실제로 더 잘 맞는 쪽을 고른다.
 * 없으면 'other'.
 */
export function classifyScreen(
  img: RgbaImage,
  area: Rect,
  profile: ScreenProfile | null,
  opts: {
    search?: ProbeSearch | false;
    /** 앱 자신의 오버레이(프레임 좌표): 이와 겹치는 탐침은 맞은 것도 틀린 것도 아닌 것으로 뺀다 */
    occluded?: readonly Rect[];
    /** 가르는 탐침이 가려 정하지 못할 때, 남은 탐침이 이 종류에도 맞으면 이것으로 본다(직전에 보던 화면) */
    keep?: ScreenKind | null;
  } = {},
): Classification {
  if (!profile) return { kind: 'other', layout: null };
  const search = opts.search === undefined ? DEFAULT_PROBE_SEARCH : opts.search;
  const occluded = opts.occluded ?? [];
  const match = occluded.length ? matchAround(occluded) : probeMatches;
  let best: Match | null = null;
  /** 가린 탐침이 있을 때: 맞은 화면 종류마다 가장 잘 맞은 것(가려서 서로 구별이 안 되는지 본다) */
  const matched = new Map<ScreenKind, Match>();
  for (const layout of profile.screens) {
    const view = viewProbes(img, area, layout.probes, occluded);
    if (!view) continue;
    // 'other'로 적은 화면은 다 보일 때만 본다: 가르는 자리가 가렸는데 남은 것만 맞아 진짜 인자 화면을 누르지 않게(D469)
    if (layout.kind === 'other' && view.hidden.length) continue;
    const n = view.seen.length;
    if (!occluded.length && best && n * 1000 + n < best.score) continue;
    const exact = countExactProbes(img, area, view.seen, search, match);
    if (exact === null) continue;
    const hit: Match = { layout, score: n * 1000 + exact, ...view };
    if (hit.score > (matched.get(layout.kind)?.score ?? -1)) matched.set(layout.kind, hit);
    if (!best || hit.score > best.score) best = hit;
  }
  // 'other'로 적은 화면은 닮은 화면으로 잘못 보지 않게 두는 것이다: 읽을 것이 없다(D469)
  const unknown = (): Classification => {
    const free = occluded.length ? judgeFree(img, area, profile, occluded, search) : {};
    return { kind: 'other', layout: null, score: 0, ...free };
  };
  if (!best || best.layout.kind === 'other') return unknown();
  matched.delete('other');
  // 어느 한쪽의 탐침 일부가 가렸고 다른 종류의 화면도 남은 탐침이 모두 맞으면, 가른 지점이 가려졌을 수 있다:
  // 정하지 않는다(APK 109: 패널을 연 채 서포트 목록을 보유 목록으로 오판 — 두 화면은 제목 띠 탐침 하나만 다르다).
  // 가린 탐침이 두 화면에 똑같이 있는 것뿐이면 가르는 데 쓰이지 않으므로 그대로 정한다
  const top = best;
  const tied = occluded.length
    ? [...matched].filter(([k, m]) => k !== top.layout.kind && splitByHidden(top, m))
    : [];
  if (tied.length) {
    // 비긴 화면 가운데서만 잇는다: 다른 화면은 이미 갈렸다
    const kept = [[top.layout.kind, top] as const, ...tied].find(([k]) => k === opts.keep)?.[1];
    if (!kept || kept.doubt)
      return {
        ...unknown(),
        blocked: [top.layout.kind, ...tied.map(([k]) => k)],
      };
    best = kept;
  }
  return { kind: best.layout.kind, layout: best.layout, score: best.score };
}

export interface ProbeSearch {
  /** 세로 탐색 범위(높이 비율, 기본 0.02 = ±2%)와 간격(기본 0.005) */
  slack: number;
  step: number;
  /** 가로 탐색 범위(폭 비율, 기본 0.01)와 간격(기본 0.01) */
  slackX?: number;
  stepX?: number;
}

/** 기본: 세로 ±2%를 0.5% 간격, 가로 ±1%를 1% 간격 → 탐침 하나에 최대 9×3 = 27번 */
export const DEFAULT_PROBE_SEARCH: ProbeSearch = Object.freeze({
  slack: 0.02,
  step: 0.005,
  slackX: 0.01,
  stepX: 0.01,
});
/** 탐침 하나에 보는 위치 수 상한(설정이 커도 넘지 않는다) */
export const MAX_PROBE_SEARCH = 45;

/**
 * 탐침을 기대 위치에서 먼저 보고, 안 맞으면 주변(±slack)을 step 간격으로 본다.
 * 비용 상한: 한 탐침당 (2·slack/step+1)² ≤ 25번(기본 설정). 맞은 이동량(정규화)을 돌려준다.
 */
export function searchProbe(
  img: RgbaImage,
  area: Rect,
  probe: ScreenProbe,
  match: (img: RgbaImage, area: Rect, probe: ScreenProbe) => boolean,
  search: ProbeSearch = DEFAULT_PROBE_SEARCH,
): { dx: number; dy: number } | null {
  if (match(img, area, probe)) return { dx: 0, dy: 0 };
  const ny = Math.max(0, Math.round(search.slack / search.step));
  const sx = search.stepX ?? search.step;
  const nx = Math.max(0, Math.round((search.slackX ?? search.slack) / sx));
  // 가까운 이동부터, 상한 MAX_PROBE_SEARCH
  const steps: [number, number][] = [];
  for (let iy = -ny; iy <= ny; iy++)
    for (let ix = -nx; ix <= nx; ix++) if (ix || iy) steps.push([ix, iy]);
  steps.sort(
    (a, b) =>
      Math.abs(a[0] * sx) +
      Math.abs(a[1] * search.step) -
      (Math.abs(b[0] * sx) + Math.abs(b[1] * search.step)),
  );
  for (const [ix, iy] of steps.slice(0, MAX_PROBE_SEARCH - 1)) {
    const dx = ix * sx;
    const dy = iy * search.step;
    const [x, y, w, h] = probe.at;
    const at: NormRect = [clamp01(x + dx), clamp01(y + dy), w, h];
    if (at[0] + w > 1 || at[1] + h > 1) continue;
    if (match(img, area, { ...probe, at })) return { dx, dy };
  }
  return null;
}
