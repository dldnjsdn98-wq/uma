/**
 * 화면비 전체 커버(T04): 기준점 레이아웃과 위치 보정. 순수 계산이다.
 *
 * - 기준점 모델: 프로필 좌표는 기준 화면비로 적고, 다른 화면비에서는 기준점에 맞춰 다시 계산한다.
 *   긴 화면: 세로 기준점(top·bottom·center·fill·scale)으로 y·높이만(가로는 폭 비례, 폭 단위 거리 유지)
 *   → UI가 위·아래로 벌어진다.
 *   넓은 화면: 높이 기준 배율 + 가로 기준점(left·center·right)으로 x·폭만(세로는 높이 비례, 높이 단위 거리 유지)
 *   → UI가 좌우 가장자리로 벌어진다(폴더블 펼침 실측).
 * - 프로필 고르기: 기준점 모델 프로필(adapt)을 대상 비율로 옮기고, 그 비율에 맞는 다른 프로필(tolerance)의 화면을
 *   앞에 둔다(예외 덮어쓰기 → 맞지 않으면 기준점 레이아웃으로). 맞는 기준점 모델이 없으면 예전처럼 tolerance만.
 * - 위치 보정: 기준 띠(landmarks)의 실제 세로 중심을 찾아 y' = s·y + o 를 구하고 레이아웃의 모든 사각형에 적용한다.
 */
import type {
  Anchor,
  AnchorX,
  NormRect,
  ScreenLandmark,
  ScreenLayout,
  ScreenProfile,
} from '@uma/schema/capture';
import type { Rect, RgbaImage } from './image.ts';
import { colorDistance, normRect, selectProfile } from './screen.ts';

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * 사각형 하나를 기준 화면비(from)에서 대상 화면비(to)로 옮긴다. 화면비 = 폭/높이.
 * - 긴 화면(to < from): 높이를 폭 단위로 재면 기준 H0 = 1/from, 대상 H1 = 1/to 이므로 k = H0/H1 = to/from.
 *   세로 기준점으로 y·높이를 계산한다.
 * - 넓은 화면(to > from): 폭을 높이 단위로 재면 기준 W0 = from, 대상 W1 = to 이므로 k = from/to.
 *   가로 기준점(anchorX)으로 x·폭을 계산한다.
 * 세로 기준점이 `scale`이면 어느 쪽이든 그대로(전체 비례).
 */
export function adaptRect(
  r: NormRect | readonly number[],
  anchor: Anchor,
  from: number,
  to: number,
  anchorX: AnchorX = 'center',
): NormRect {
  const [x, y, w, h] = r as [number, number, number, number];
  if (anchor === 'scale' || Math.abs(from - to) < 1e-9) return [x, y, w, h];
  if (to > from) return adaptRectX([x, y, w, h], anchorX, from / to);
  const k = to / from;
  let y1: number;
  let h1: number;
  switch (anchor) {
    case 'top':
      h1 = h * k;
      y1 = y * k;
      break;
    case 'bottom':
      h1 = h * k;
      y1 = 1 - h1 - (1 - y - h) * k;
      break;
    case 'center':
      h1 = h * k;
      y1 = 0.5 + (y + h / 2 - 0.5) * k - h1 / 2;
      break;
    case 'fill': {
      const top = y * k;
      const bottom = (1 - y - h) * k;
      y1 = top;
      h1 = Math.max(0.001, 1 - top - bottom);
      break;
    }
  }
  const yy = clamp01(y1);
  return [x, yy, w, Math.max(0.001, Math.min(1 - yy, h1))];
}

/** 넓은 화면: 폭 k배(높이 비례), x는 가로 기준점에서 높이 단위 거리 유지. y·높이는 그대로 */
function adaptRectX(r: NormRect, anchorX: AnchorX, k: number): NormRect {
  const [x, y, w, h] = r;
  const w1 = w * k;
  let x1: number;
  switch (anchorX) {
    case 'left':
      x1 = x * k;
      break;
    case 'right':
      x1 = 1 - (1 - x) * k;
      break;
    case 'center':
      x1 = 0.5 + (x - 0.5) * k;
      break;
  }
  const xx = clamp01(x1);
  return [xx, y, Math.max(0.001, Math.min(1 - xx, w1)), h];
}

/** 레이아웃 전체를 옮긴다(탐침·목록·그림·영역·기준 띠). 같은 비율이면 그대로 */
export function adaptLayout(layout: ScreenLayout, from: number, to: number): ScreenLayout {
  if (Math.abs(from - to) < 1e-9) return layout;
  const def: Anchor = layout.anchors?.default ?? 'scale';
  const defX: AnchorX = layout.anchorsX?.default ?? 'center';
  const a = (v: Anchor | undefined) => v ?? def;
  const ax = (v: AnchorX | undefined) => v ?? defX;
  const ad = layout.anchors;
  const adX = layout.anchorsX;
  const out: ScreenLayout = {
    ...layout,
    probes: layout.probes.map((p) => ({
      ...p,
      at: adaptRect(p.at, a(p.anchor), from, to, ax(p.anchorX)),
    })),
  };
  if (layout.list) out.list = adaptRect(layout.list, a(ad?.list), from, to, ax(adX?.list));
  if (layout.art) out.art = adaptRect(layout.art, a(ad?.art), from, to, ax(adX?.art));
  if (layout.regions)
    out.regions = Object.fromEntries(
      Object.entries(layout.regions).map(([k, r]) => [
        k,
        adaptRect(r, a(ad?.regions?.[k]), from, to, ax(adX?.regions?.[k])),
      ]),
    );
  if (layout.landmarks)
    out.landmarks = layout.landmarks.map((l) => ({
      ...l,
      at: adaptRect(l.at, a(l.anchor), from, to, ax(l.anchorX)),
    }));
  // 타일 폭은 영역 폭 비율: 넓은 화면에서는 높이 비례라 비율이 줄어든다. 긴 화면·세로/가로 비는 그대로
  if (layout.tile && to > from && a(ad?.list) !== 'scale')
    out.tile = { ...layout.tile, width: layout.tile.width * (from / to) };
  return out;
}

/** 이 화면비에서 자리를 재지 않은 탐침을 판정에서 뺀다. 자리는 옮긴 채로 남겨 진단에 쓴다 */
function holdUnmeasured(layout: ScreenLayout, aspect: number): ScreenLayout {
  const known = (p: ScreenLayout['probes'][number]) =>
    !p.measured || (aspect >= p.measured[0] && aspect <= p.measured[1]);
  if (layout.probes.every(known)) return layout;
  return {
    ...layout,
    probes: layout.probes.filter(known),
    unverified: layout.probes.filter((p) => !known(p)),
  };
}

const resolved = new Map<string, ScreenProfile | null>();
/** resolveProfile이 예외(그 비율 프로필)로 앞에 둔 화면 */
const overrideLayouts = new WeakSet<ScreenLayout>();
/** 진단용: 이 화면이 그 비율 프로필의 예외 화면인지 */
export const isOverrideLayout = (l: ScreenLayout): boolean => overrideLayouts.has(l);
let resolvedFor: readonly ScreenProfile[] | null = null;

/**
 * 게임 영역 크기에 맞는 프로필을 만든다.
 * 1) 기준점 모델 프로필(adapt 범위 안)이 있으면 대상 비율로 옮긴 화면을 쓰고,
 *    그 비율에 tolerance로 맞는 다른 프로필의 화면을 **앞에** 둔다(같은 종류면 그쪽을 먼저 시도).
 * 2) 기준점 모델이 없으면 예전처럼 tolerance 안에서 가장 가까운 프로필(selectProfile).
 * 결과는 비율(소수 셋째 자리)별로 기억한다.
 */
export function resolveProfile(
  profiles: readonly ScreenProfile[],
  width: number,
  height: number,
): ScreenProfile | null {
  if (resolvedFor !== profiles) {
    resolved.clear();
    resolvedFor = profiles;
  }
  const aspect = width / height;
  const key = aspect.toFixed(3);
  if (resolved.has(key)) return resolved.get(key)!;
  const exact = selectProfile(profiles, width, height);
  // 기준점 모델: 범위 안에서 기준 비율이 가장 가까운 것
  let base: ScreenProfile | null = null;
  for (const p of profiles) {
    if (!p.adapt || aspect < p.adapt.min || aspect > p.adapt.max) continue;
    if (!base || Math.abs(p.aspect - aspect) < Math.abs(base.aspect - aspect)) base = p;
  }
  let out: ScreenProfile | null;
  if (!base) out = exact;
  else {
    const adapted = base.screens.map((s) =>
      holdUnmeasured(adaptLayout(s, base!.aspect, aspect), aspect),
    );
    // 그 비율에 맞는 다른 프로필(파일이 달라도)의 화면은 예외로 앞에 둔다(가까운 비율 먼저)
    const overrides = profiles
      .filter((p) => p !== base && Math.abs(p.aspect - aspect) <= p.tolerance)
      .sort((a, b) => Math.abs(a.aspect - aspect) - Math.abs(b.aspect - aspect));
    out = {
      id: overrides.length ? `${overrides[0]!.id}+${base.id}` : `${base.id}@${key}`,
      label: base.label,
      aspect,
      tolerance: base.tolerance,
      screens: [...overrides.flatMap((p) => p.screens), ...adapted],
    };
    for (const p of overrides) for (const s of p.screens) overrideLayouts.add(s);
  }
  resolved.set(key, out);
  return out;
}

// ── 기준 띠로 배율·오프셋 보정 ───────────────────────────────────────────────

/** y' = scale·y + offset (정규화 세로 좌표) */
export interface Calibration {
  scale: number;
  offset: number;
}

export const IDENTITY_CALIBRATION: Calibration = Object.freeze({ scale: 1, offset: 0 });

/**
 * 기준 띠가 실제로 있는 세로 구간(정규화 [위, 아래])을 찾는다: 기대 위치 ±slack(높이 비율) 안에서 띠 가로 범위의
 * 60% 이상이 띠 색인 줄들 중, 기대 중심에 가장 가까운 연속 구간. 못 찾으면 null.
 */
export function findLandmark(
  img: RgbaImage,
  area: Rect,
  lm: ScreenLandmark,
  slack = 0.06,
): [number, number] | null {
  const r = normRect(lm.at, area);
  const tol = lm.tolerance ?? 40;
  const y0 = Math.max(area.y, Math.floor(r.y - slack * area.height));
  const y1 = Math.min(area.y + area.height - 1, Math.ceil(r.y + r.height + slack * area.height));
  const xs: number[] = [];
  const step = Math.max(1, Math.floor(r.width / 64));
  for (let x = r.x; x < r.x + r.width; x += step) xs.push(x);
  if (!xs.length) return null;
  const rowOk = (y: number) => {
    let n = 0;
    for (const x of xs) {
      const o = (y * img.width + x) * 4;
      if (colorDistance([img.data[o]!, img.data[o + 1]!, img.data[o + 2]!], lm.color) <= tol) n++;
    }
    return n >= xs.length * 0.6;
  };
  const runs: [number, number][] = [];
  let start = -1;
  for (let y = y0; y <= y1; y++) {
    if (rowOk(y)) {
      if (start < 0) start = y;
    } else if (start >= 0) {
      runs.push([start, y - 1]);
      start = -1;
    }
  }
  if (start >= 0) runs.push([start, y1]);
  // 너무 얇은 구간(글자·선)은 띠가 아니다: 기대 높이의 40% 이상
  const minH = Math.max(2, r.height * 0.4);
  const want = r.y + r.height / 2;
  let best: [number, number] | null = null;
  const mid = (x: [number, number]) => (x[0] + x[1] + 1) / 2;
  for (const run of runs) {
    if (run[1] - run[0] + 1 < minH) continue;
    if (best === null || Math.abs(mid(run) - want) < Math.abs(mid(best) - want)) best = run;
  }
  return best === null
    ? null
    : [(best[0] - area.y) / area.height, (best[1] + 1 - area.y) / area.height];
}

/**
 * 띠에서 잴 기준선: 화면 위 끝에 붙은 띠는 아래 가장자리, 아래 끝에 붙은 띠는 위 가장자리(화면 밖으로 잘려도
 * 흔들리지 않는 쪽), 그 밖은 가운데. [기대값, 실제값]
 */
function landmarkLine(lm: ScreenLandmark, got: [number, number]): [number, number] {
  const [, y, , h] = lm.at;
  if (y <= 0.005) return [y + h, got[1]];
  if (y + h >= 0.995) return [y, got[0]];
  return [y + h / 2, (got[0] + got[1]) / 2];
}

/**
 * 기준 띠로 보정값을 구한다. 띠가 둘 이상 찾히면 가장 먼 둘로 배율+오프셋, 하나면 오프셋만.
 * 하나도 못 찾거나 결과가 비현실적이면(배율 0.9~1.1, 오프셋 ±5% 밖) null.
 */
export function calibrateLayout(
  img: RgbaImage,
  area: Rect,
  layout: ScreenLayout,
): Calibration | null {
  const found: { want: number; got: number }[] = [];
  for (const lm of layout.landmarks ?? []) {
    const run = findLandmark(img, area, lm);
    if (run === null) continue;
    const [want, got] = landmarkLine(lm, run);
    found.push({ want, got });
  }
  if (!found.length) return null;
  let cal: Calibration;
  if (found.length === 1) cal = { scale: 1, offset: found[0]!.got - found[0]!.want };
  else {
    found.sort((a, b) => a.want - b.want);
    const a = found[0]!;
    const b = found[found.length - 1]!;
    if (b.want - a.want < 0.1) cal = { scale: 1, offset: (a.got - a.want + b.got - b.want) / 2 };
    else {
      const scale = (b.got - a.got) / (b.want - a.want);
      cal = { scale, offset: a.got - scale * a.want };
    }
  }
  if (cal.scale < 0.9 || cal.scale > 1.1 || Math.abs(cal.offset) > 0.05) return null;
  return cal;
}

const calRect = (r: NormRect, c: Calibration): NormRect => {
  const y = clamp01(c.scale * r[1] + c.offset);
  const h = Math.max(0.001, Math.min(1 - y, c.scale * r[3]));
  return [r[0], y, r[2], h];
};

/** 보정값을 레이아웃의 모든 사각형(탐침·목록·그림·영역·기준 띠)에 적용 */
export function applyCalibration(layout: ScreenLayout, c: Calibration): ScreenLayout {
  if (c.scale === 1 && c.offset === 0) return layout;
  const out: ScreenLayout = {
    ...layout,
    probes: layout.probes.map((p) => ({ ...p, at: calRect(p.at, c) })),
  };
  if (layout.list) out.list = calRect(layout.list, c);
  if (layout.art) out.art = calRect(layout.art, c);
  if (layout.regions)
    out.regions = Object.fromEntries(
      Object.entries(layout.regions).map(([k, r]) => [k, calRect(r, c)]),
    );
  if (layout.landmarks)
    out.landmarks = layout.landmarks.map((l) => ({ ...l, at: calRect(l.at, c) }));
  return out;
}
