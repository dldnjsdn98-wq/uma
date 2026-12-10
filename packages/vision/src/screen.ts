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
export const colorDistance = (a: readonly number[], b: readonly number[]): number =>
  Math.max(Math.abs(a[0]! - b[0]!), Math.abs(a[1]! - b[1]!), Math.abs(a[2]! - b[2]!));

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

export function probeMatches(img: RgbaImage, area: Rect, probe: ScreenProbe): boolean {
  const s = regionStats(img, normRect(probe.at, area));
  if (probe.color && colorDistance(s.mean, probe.color) > (probe.tolerance ?? 36)) return false;
  if (probe.texture?.min != null && s.std < probe.texture.min) return false;
  if (probe.texture?.max != null && s.std > probe.texture.max) return false;
  return true;
}

export interface Classification {
  kind: ScreenKind;
  layout: ScreenLayout | null;
}

/**
 * 화면 종류 판별: 탐침이 모두 맞는 레이아웃 중 탐침이 가장 많은(가장 구체적인) 것. 없으면 'other'.
 */
export function classifyScreen(
  img: RgbaImage,
  area: Rect,
  profile: ScreenProfile | null,
): Classification {
  if (!profile) return { kind: 'other', layout: null };
  let best: ScreenLayout | null = null;
  for (const layout of profile.screens) {
    if (best && layout.probes.length <= best.probes.length) continue;
    if (layout.probes.every((p) => probeMatches(img, area, p))) best = layout;
  }
  return best ? { kind: best.kind, layout: best } : { kind: 'other', layout: null };
}
