/**
 * 프레임에서 게임 영역과 화면 종류를 함께 고른다: 사용자 지정·고정된 후보·자동 자르기·전체 프레임·외부 후보를
 * 같은 판정 점수로 겨룬다. 이어서 이긴 외부 후보는 고정하고(흐름·프레임 크기마다),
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
  /** 제자리가 아니라 주변에서 맞은 탐침 수(영역이 맞을수록 적다) */
  shifted: number;
  /** 보인 기준 띠 수 */
  landmarks: number;
  from: AreaSource;
  /** 'other'일 때만: 앱 오버레이가 가려 정하지 못한 화면 종류들 */
  blocked?: ScreenKind[];
  /** 'other'일 때만: 가리지 않은 탐침은 모두 맞은 화면 종류들 */
  partial?: ScreenKind[];
  /** 'other'일 때만: 견준 영역 모두에서 가리지 않은 탐침이 틀린 화면 종류들 */
  ruledOut?: ScreenKind[];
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
  /** 프레임 흐름이 끊겼다(일시정지): 이어서 이긴 기록만 버리고 고정은 둔다. stream을 주면 그 흐름만 */
  interrupt(stream?: string): void;
  /** 고정한 영역을 푼다. stream을 주면 그 흐름만 */
  unlock(stream?: string): void;
}

/** 후보가 자동 영역을 이만큼 이어서 이겨야 고정한다(화면이 바뀌는 순간의 한 프레임으로는 안 된다) */
const LOCK_WINS = 3;
/** 고정한 영역이 이만큼 연속으로 판정에 실패하면 푼다 */
const LOCK_MISSES = 12;
/** 고정 중에도 자동 영역과 다시 겨루는 간격. 멈춘 화면은 프레임이 2초에 하나만 와서 시간도 함께 본다 */
const RECHECK_FRAMES = 5;
const RECHECK_MS = 1_500;
/** 후보 자리가 이만큼(px) 흔들려도 같은 후보로 본다(네이티브가 프레임마다 다시 잰다) */
const JITTER = 2;
/**
 * 패널이 가르는 자리를 가려도 직전에 보던 화면으로 이어 보는 종류(D369). 인자 상세와 서포트 상세는 띠 하나만 다르다.
 * 보유 목록과 서포트 목록도 제목 하나만 다르지만, 잘못 이으면 다른 목록을 세므로 넣지 않는다(APK 109)
 */
const KEEP_KINDS: ReadonlySet<ScreenKind> = new Set<ScreenKind>(['factor-detail']);
/** 이만큼까지는 못 알아본 프레임이 끼어도 이어 본다: 패널을 펴는 동안은 그림과 알려 준 자리가 어긋난다 */
const KEEP_MISSES = 2;

/** 아직 고정하지 않은, 이어서 이기는 중인 후보(흐름마다 하나) */
interface Streak {
  size: string;
  area: Rect;
  wins: number;
}

/** 마지막으로 알아본 화면과 그 뒤 못 알아본 프레임 수(흐름마다 하나) */
interface Recent {
  kind: ScreenKind;
  misses: number;
}

/** 고정한 후보(흐름·프레임 크기마다 하나) */
interface Lock {
  area: Rect;
  misses: number;
  /** 마지막으로 자동 영역과 겨뤘을 때의 화면 종류·시각과 그 뒤 지난 프레임 수 */
  kind: ScreenKind;
  checkedAt: number;
  age: number;
}

const near = (a: Rect, b: Rect, slack: number): boolean =>
  Math.abs(a.x - b.x) <= slack &&
  Math.abs(a.y - b.y) <= slack &&
  Math.abs(a.width - b.width) <= slack &&
  Math.abs(a.height - b.height) <= slack;

/**
 * 후보 영역(고정한 것 포함)보다 앞의 영역이 같거나 더 맞는가. 같은 화면으로 판정했으면 점수 대신 제자리를 벗어난 탐침 수로 본다:
 * 점수는 보이는 탐침 수가 크게 좌우해서, 앱 오버레이가 맞는 영역의 탐침만 가리면 어긋난 쪽이 이긴다.
 */
function fitsAsWell(own: AreaPick, cand: AreaPick): boolean {
  if (own.kind === 'other') return false;
  if (own.kind !== cand.kind) return own.score >= cand.score;
  if (own.shifted !== cand.shifted) return own.shifted < cand.shifted;
  return own.landmarks >= cand.landmarks;
}

/** 판정된 쪽 중 점수가 높은 것, 없으면 프로필이 있는 쪽, 그다음 앞의 것 */
function better(a: AreaPick, b: AreaPick): AreaPick {
  if (b.kind !== 'other' && (a.kind === 'other' || b.score > a.score)) return b;
  if (a.kind === 'other' && b.kind === 'other') {
    const best = betterUnknown(a, b);
    // 한 영역에서만 틀린 것은 영역이 어긋나서일 수 있다
    const ruledOut = a.ruledOut?.filter((k) => b.ruledOut?.includes(k));
    const { ruledOut: _own, ...rest } = best;
    return { ...rest, ...(ruledOut?.length && { ruledOut }) };
  }
  return a;
}

/** 둘 다 못 알아봤을 때: 프로필, 비긴 화면, 보이는 탐침이 맞은 화면이 있는 쪽 차례로, 같으면 앞의 것 */
function betterUnknown(a: AreaPick, b: AreaPick): AreaPick {
  if (!a.profile && b.profile) return b;
  if (!a.blocked && b.blocked) return b;
  if (!a.blocked && !a.partial && b.partial) return b;
  return a;
}

/** 사용자의 요청에 직전에 보던 화면을 더한 것 */
type Request = AreaRequest & { keep: ScreenKind | null };

function tryArea(pixels: RgbaImage, area: Rect, from: AreaSource, req: Request): AreaPick {
  const profile = resolveProfile(req.profiles, area.width, area.height);
  const c = classifyScreen(
    pixels,
    area,
    profile,
    req.occluded.length ? { occluded: req.occluded, keep: req.keep } : {},
  );
  // classifyScreen의 점수 = 보이는 탐침 수 × 1000 + 제자리에서 맞은 수
  const base = c.score ?? 0;
  const shifted = Math.floor(base / 1000) - (base % 1000);
  // 기준 띠가 실제로 보이면 가산(영역이 맞을수록 많이 찾힌다)
  const landmarks = (c.layout?.landmarks ?? []).filter((lm) =>
    findLandmark(pixels, area, lm),
  ).length;
  const score = base + landmarks * 10;
  return {
    area,
    profile,
    kind: c.kind,
    layout: c.layout,
    score,
    shifted,
    landmarks,
    from,
    ...(c.blocked && { blocked: c.blocked }),
    ...(c.partial && { partial: c.partial }),
    ...(c.ruledOut && { ruledOut: c.ruledOut }),
  };
}

/** 프레임만 보고 정한 영역: 자동 자르기, 판정하지 못하면 전체 프레임 */
function tryOwn(pixels: RgbaImage, req: Request): AreaPick {
  const full: Rect = { x: 0, y: 0, width: pixels.width, height: pixels.height };
  const auto = tryArea(pixels, detectGameArea(pixels), 'auto', req);
  // 잘라 낼 것이 없었으면 같은 영역을 두 번 보지 않는다
  if (auto.kind !== 'other' || near(auto.area, full, 0)) return auto;
  return better(auto, tryArea(pixels, full, 'full', req));
}

export function createAreaPicker(): AreaPicker {
  const locks = createStreamMemory<Lock>();
  const streaks = createStreamMemory<Streak>();
  const recents = createStreamMemory<Recent>();

  /** 고정된 외부 후보 영역이 아직 맞으면 그것(같은 소스 동안) */
  const tryLocked = (pixels: RgbaImage, req: Request, size: string): AreaPick | null => {
    const lock = locks.get(req.stream, size);
    if (!lock) return null;
    const p = tryArea(pixels, lock.area, 'locked', req);
    if (p.kind === 'other') {
      if (++lock.misses >= LOCK_MISSES) locks.delete(req.stream, size);
      return null;
    }
    lock.misses = 0;
    lock.age++;
    const elapsed = Math.abs(Date.now() - lock.checkedAt);
    if (p.kind === lock.kind && lock.age < RECHECK_FRAMES && elapsed < RECHECK_MS) return p;
    Object.assign(lock, { kind: p.kind, checkedAt: Date.now(), age: 0 });
    // 어긋난 후보도 판정은 통과할 수 있다(D82): 자동 영역이 같거나 더 맞으면 고정을 푼다
    const own = tryOwn(pixels, req);
    if (!fitsAsWell(own, p)) return p;
    locks.delete(req.stream, size);
    return own;
  };

  /** 자동 자르기·전체 프레임과 외부 후보를 겨룬다 */
  const search = (pixels: RgbaImage, req: Request, size: string): AreaPick => {
    let best = tryOwn(pixels, req);
    for (const r of req.areaCandidates ?? []) {
      const p = tryArea(pixels, frameRect(r, pixels), 'candidate', req);
      // 고정을 풀 때와 같은 기준으로 견준다: 다르면 풀자마자 다시 고정하기를 되풀이한다
      if (p.kind === 'other') best = better(best, p);
      else if (!fitsAsWell(best, p)) best = p;
    }
    // 고정한 영역이 이 프레임만 실패한 것일 수 있다: 이번 프레임은 이긴 쪽을 쓰되 고정은 LOCK_MISSES까지 둔다
    if (!locks.get(req.stream, size)) trackWins(best, req.stream, size);
    return best;
  };

  /** 이어서 이긴 후보를 세고, LOCK_WINS가 되면 고정한다 */
  const trackWins = (best: AreaPick, stream: string, size: string): void => {
    if (best.from !== 'candidate' || best.kind === 'other') return streaks.clear(stream);
    const last = streaks.get(stream, '');
    const same = last && last.size === size && near(last.area, best.area, JITTER);
    const wins = same ? last.wins + 1 : 1;
    if (wins < LOCK_WINS) {
      streaks.set(stream, '', { size, area: same ? last.area : best.area, wins });
      return;
    }
    streaks.clear(stream);
    const { area, kind } = best;
    locks.set(stream, size, { area, misses: 0, kind, checkedAt: Date.now(), age: 0 });
  };

  const choose = (pixels: RgbaImage, req: Request, size: string): AreaPick => {
    if (req.manualArea) {
      streaks.clear(req.stream);
      return tryArea(pixels, frameRect(req.manualArea, pixels), 'manual', req);
    }
    return tryLocked(pixels, req, size) ?? search(pixels, req, size);
  };

  return {
    pick(pixels, req) {
      const size = `${pixels.width}x${pixels.height}`;
      const recent = recents.get(req.stream, size);
      const keep = recent && KEEP_KINDS.has(recent.kind) ? recent.kind : null;
      const picked = choose(pixels, { ...req, keep }, size);
      if (picked.kind !== 'other') {
        recents.clear(req.stream);
        recents.set(req.stream, size, { kind: picked.kind, misses: 0 });
      } else if (recent && ++recent.misses > KEEP_MISSES) recents.clear(req.stream);
      return picked;
    },
    interrupt(stream) {
      streaks.clear(stream);
      recents.clear(stream);
    },
    unlock(stream) {
      streaks.clear(stream);
      recents.clear(stream);
      locks.clear(stream);
    },
  };
}
