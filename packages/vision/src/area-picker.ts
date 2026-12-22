/**
 * 프레임에서 게임 영역과 화면 종류를 함께 고른다: 사용자 지정·고정된 후보·자동 자르기·전체 프레임·외부 후보를
 * 같은 판정 점수로 겨룬다. 자동 영역이 판정하지 못하는 동안 이어서 이긴 외부 후보는 고정하고(흐름·프레임 크기마다),
 * 고정 중에도 가끔 자동 영역과 다시 겨뤄 필요 없어지면 푼다.
 */
import type { NormRect, ScreenKind, ScreenLayout, ScreenProfile } from '@uma/schema/capture';
import type { Rect, RgbaImage } from './image.ts';
import { findLandmark, resolveProfile } from './layout.ts';
import { classifyScreen, detectGameArea } from './screen.ts';
import { frameRect } from './frame-rect.ts';
import { createStreamMemory } from './stream-memory.ts';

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

/** 자동 영역이 판정하지 못하는 동안 후보가 이만큼 이어서 이겨야 고정한다(화면이 바뀌는 순간의 한 프레임으로는 안 된다) */
const LOCK_WINS = 3;
/** 고정한 영역이 이만큼 연속으로 판정에 실패하면 푼다 */
const LOCK_MISSES = 12;
/** 고정 중에도 이만큼마다, 그리고 화면 종류가 바뀌면 자동 영역과 다시 겨룬다 */
const RECHECK_FRAMES = 5;

/** 외부 후보가 이긴 기록 */
interface Winner {
  area: Rect;
  /** 이어서 이긴 프레임 수(LOCK_WINS가 되면 고정) */
  wins: number;
  misses: number;
  /** 마지막으로 자동 영역과 겨뤘을 때의 화면 종류와 그 뒤 지난 프레임 수 */
  kind: ScreenKind;
  age: number;
}

const sameRect = (a: Rect, b: Rect): boolean =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/** 판정된 쪽 중 점수가 높은 것, 없으면 프로필이 있는 쪽, 그다음 앞의 것 */
function better(a: AreaPick, b: AreaPick): AreaPick {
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

/** 프레임만 보고 정한 영역: 자동 자르기, 판정하지 못하면 전체 프레임 */
function tryOwn(pixels: RgbaImage, req: AreaRequest): AreaPick {
  const full: Rect = { x: 0, y: 0, width: pixels.width, height: pixels.height };
  const auto = tryArea(pixels, detectGameArea(pixels), 'auto', req);
  // 잘라 낼 것이 없었으면 같은 영역을 두 번 보지 않는다
  if (auto.kind !== 'other' || sameRect(auto.area, full)) return auto;
  return better(auto, tryArea(pixels, full, 'full', req));
}

export function createAreaPicker(): AreaPicker {
  /** 이긴 외부 후보 영역(키: 프레임 크기) */
  const winners = createStreamMemory<Winner>();

  /** 고정된 외부 후보 영역이 아직 맞으면 그것(같은 소스 동안) */
  const tryLocked = (pixels: RgbaImage, req: AreaRequest, key: string): AreaPick | null => {
    const w = winners.get(req.stream, key);
    if (!w || w.wins < LOCK_WINS) return null;
    const p = tryArea(pixels, w.area, 'locked', req);
    if (p.kind === 'other') {
      if (++w.misses >= LOCK_MISSES) winners.delete(req.stream, key);
      return null;
    }
    w.misses = 0;
    if (p.kind === w.kind && ++w.age < RECHECK_FRAMES) return p;
    w.kind = p.kind;
    w.age = 0;
    // 어긋난 후보도 판정은 통과할 수 있다(D82): 자동 영역이 같거나 더 맞으면 고정을 푼다
    const own = tryOwn(pixels, req);
    if (own.kind === 'other' || own.score < p.score) return p;
    winners.delete(req.stream, key);
    return own;
  };

  /** 자동 자르기·전체 프레임과 외부 후보를 겨룬다 */
  const search = (pixels: RgbaImage, req: AreaRequest, key: string): AreaPick => {
    const own = tryOwn(pixels, req);
    let best = own;
    for (const r of req.areaCandidates ?? [])
      best = better(best, tryArea(pixels, frameRect(r, pixels), 'candidate', req));
    const w = winners.get(req.stream, key);
    if (own.kind === 'other' && best.kind !== 'other') {
      const wins = w && sameRect(w.area, best.area) ? w.wins + 1 : 1;
      winners.set(req.stream, key, { area: best.area, wins, misses: 0, kind: best.kind, age: 0 });
    } else if (own.kind !== 'other' || (w && w.wins < LOCK_WINS)) winners.delete(req.stream, key);
    return best;
  };

  return {
    pick(pixels, req) {
      if (req.manualArea) return tryArea(pixels, frameRect(req.manualArea, pixels), 'manual', req);
      const key = `${pixels.width}x${pixels.height}`;
      return tryLocked(pixels, req, key) ?? search(pixels, req, key);
    },
    unlock: (stream) => winners.clear(stream),
  };
}
