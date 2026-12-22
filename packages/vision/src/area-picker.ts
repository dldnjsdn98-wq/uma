/**
 * 프레임에서 게임 영역과 화면 종류를 함께 고른다: 사용자 지정·고정된 후보·자동 자르기·전체 프레임·외부 후보를
 * 같은 판정 점수로 겨룬다. 이긴 외부 후보는 같은 소스(흐름·프레임 크기) 동안 고정한다.
 */
import type { NormRect, ScreenKind, ScreenLayout, ScreenProfile } from '@uma/schema/capture';
import type { Rect, RgbaImage } from './image.ts';
import { findLandmark, resolveProfile } from './layout.ts';
import { classifyScreen, detectGameArea, normRect } from './screen.ts';

export type AreaSource = 'manual' | 'locked' | 'auto' | 'full' | 'candidate';

export interface AreaPick {
  area: Rect;
  profile: ScreenProfile | null;
  kind: ScreenKind;
  layout: ScreenLayout | null;
  score: number;
  from: AreaSource;
}

export interface AreaRequest {
  profiles: readonly ScreenProfile[];
  manualArea?: NormRect | null;
  areaCandidates?: readonly NormRect[];
  /** 앱 자신의 오버레이(프레임 좌표) */
  occluded: readonly Rect[];
  stream: string;
}

export interface AreaPicker {
  pick(pixels: RgbaImage, req: AreaRequest): AreaPick;
  /** 고정한 영역을 푼다. stream을 주면 그 흐름만 */
  unlock(stream?: string): void;
}

/** 고정한 외부 후보 영역이 이만큼 연속으로 판정에 실패하면 풀고 다시 찾는다 */
const LOCK_MISSES = 12;

/** 프레임 안의 정수 사각형으로 맞춘다(크기는 1 이상) */
export const clampRect = (r: Rect, w: number, h: number): Rect => {
  const x = Math.max(0, Math.min(w - 1, Math.round(r.x)));
  const y = Math.max(0, Math.min(h - 1, Math.round(r.y)));
  return {
    x,
    y,
    width: Math.max(1, Math.min(w - x, Math.round(r.width))),
    height: Math.max(1, Math.min(h - y, Math.round(r.height))),
  };
};

/** 정규화 사각형 → 프레임 좌표(정수) */
export const frameRect = (r: NormRect, img: RgbaImage): Rect =>
  clampRect(
    normRect(r, { x: 0, y: 0, width: img.width, height: img.height }),
    img.width,
    img.height,
  );

/** `<흐름>|…` 키를 쓰는 기억에서 한 흐름 또는 전부를 지운다 */
export function clearByStream(map: Map<string, unknown>, stream?: string): void {
  if (stream === undefined) map.clear();
  else for (const k of [...map.keys()]) if (k.startsWith(`${stream}|`)) map.delete(k);
}

/** 판정된 쪽 중 점수가 높은 것, 없으면 프로필이 있는 쪽, 그다음 앞의 것 */
function better(a: AreaPick | null, b: AreaPick): AreaPick {
  if (!a) return b;
  if (b.kind !== 'other' && (a.kind === 'other' || b.score > a.score)) return b;
  if (a.kind === 'other' && b.kind === 'other' && !a.profile && b.profile) return b;
  return a;
}

function tryArea(pixels: RgbaImage, area: Rect, from: AreaSource, req: AreaRequest): AreaPick {
  const profile = resolveProfile(req.profiles, area.width, area.height);
  const c = classifyScreen(
    pixels,
    area,
    profile,
    req.occluded.length ? { occluded: req.occluded } : {},
  );
  let score = c.score ?? 0;
  // 기준 띠가 실제로 보이면 가산(영역이 맞을수록 많이 찾힌다)
  if (c.layout?.landmarks)
    for (const lm of c.layout.landmarks) if (findLandmark(pixels, area, lm)) score += 10;
  return { area, profile, kind: c.kind, layout: c.layout, score, from };
}

export function createAreaPicker(): AreaPicker {
  const lockedArea = new Map<string, { area: Rect; misses: number }>();

  /** 고정된 외부 후보 영역이 아직 맞으면 그것(같은 소스 동안) */
  const tryLocked = (pixels: RgbaImage, req: AreaRequest, key: string): AreaPick | null => {
    const locked = lockedArea.get(key);
    if (!locked) return null;
    const p = tryArea(pixels, locked.area, 'locked', req);
    if (p.kind !== 'other') {
      locked.misses = 0;
      return p;
    }
    if (++locked.misses >= LOCK_MISSES) lockedArea.delete(key);
    return null;
  };

  /** 자동 자르기 → 전체 프레임(앞에서 판정되면 건너뜀) → 외부 후보 */
  const search = (pixels: RgbaImage, req: AreaRequest, key: string): AreaPick => {
    const full: Rect = { x: 0, y: 0, width: pixels.width, height: pixels.height };
    let best = tryArea(pixels, detectGameArea(pixels), 'auto', req);
    if (best.kind === 'other') best = better(best, tryArea(pixels, full, 'full', req));
    for (const r of req.areaCandidates ?? [])
      best = better(best, tryArea(pixels, frameRect(r, pixels), 'candidate', req));
    if (best.from === 'candidate' && best.kind !== 'other')
      lockedArea.set(key, { area: best.area, misses: 0 });
    return best;
  };

  return {
    pick(pixels, req) {
      if (req.manualArea) return tryArea(pixels, frameRect(req.manualArea, pixels), 'manual', req);
      const key = `${req.stream}|${pixels.width}x${pixels.height}`;
      return tryLocked(pixels, req, key) ?? search(pixels, req, key);
    },
    unlock: (stream) => clearByStream(lockedArea, stream),
  };
}
