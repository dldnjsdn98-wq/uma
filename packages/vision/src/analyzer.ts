/**
 * 프레임 분석기(CAP-02~05): 프레임 하나를 받아 게임 영역·화면 종류·스크롤을 정하고, 그 프레임에 대한
 * 영역 대조·돌파·인자 카드·자르기 요청을 처리한다. 프레임은 메모리에 최근 몇 장만 두고 저장하지 않는다.
 *
 * 브라우저에서는 @uma/workers의 비전 Worker 안에서 돌고(메인 스레드는 id로 요청), Node 측정 도구는 직접 쓴다.
 * OpenCV·템플릿은 주입한다(순수 규칙).
 */
import type {
  LimitBreakSpec,
  NormRect,
  ScreenKind,
  ScreenLayout,
  ScreenProfile,
} from '@uma/schema/capture';
import type { CandidateGroup } from './group.ts';
import { cropRgba, resizeRgba, type Rect, type RgbaImage } from './image.ts';
import { readLimitBreak, readLimitBreakNear, type LimitBreakRead } from './limit-break.ts';
import type { FeatureMatcher, MatchParams, OrbTemplateView } from './orb.ts';
import { binarizeFactorName, findFactorCards, type FactorCardHit } from './factor.ts';
import {
  classifyScreen,
  detectGameArea,
  explainScreen,
  normRect,
  type ScreenCandidate,
} from './screen.ts';
import {
  applyCalibration,
  calibrateLayout,
  findLandmark,
  isOverrideLayout,
  resolveProfile,
  type Calibration,
} from './layout.ts';
import { estimateScroll, scrollSample, type ScrollEstimate } from './track.ts';
import type { GrayImage } from './image.ts';

export type TemplateKindName = 'cards' | 'supports';

export interface IngestOptions {
  profiles: readonly ScreenProfile[];
  /** 사용자가 지정한 인식 영역(정규화, 프레임 기준). 없으면 자동 자르기 */
  manualArea?: NormRect | null;
  /** 개발용 판정 진단을 FrameInfo.candidates에 담는다(비용이 커서 진단 화면에서만) */
  diagnostics?: boolean;
  /**
   * 게임 영역 후보(정규화, 프레임 기준)를 더한다. 예: 안드로이드(T19)가 낸 "가운데 9:16 기둥" 후보.
   * 자동 자르기·전체 프레임·분석기 자체 기둥 후보와 같은 판정 점수로 겨룬다.
   */
  areaCandidates?: readonly NormRect[];
}

export interface FrameInfo {
  id: number;
  width: number;
  height: number;
  /** 게임 영역(프레임 좌표) */
  area: Rect;
  profileId: string | null;
  kind: ScreenKind;
  layout: ScreenLayout | null;
  /** 목록 영역(프레임 좌표). 목록이 없는 화면이면 null */
  list: Rect | null;
  /**
   * 직전 같은 화면 프레임 대비 목록 내용 이동량(프레임 픽셀, 양수 = 아래로 스크롤).
   * 첫 프레임·화면이 바뀐 경우·추정 실패면 null
   */
  scroll: { dy: number; ok: boolean; error: number } | null;
  /** 개발용 판정 진단(IngestOptions.diagnostics일 때만): 화면 후보별 탐침 결과, 맞은 비율 순 최대 4개 */
  candidates?: ScreenCandidate[];
}

export interface FrameAnalyzer {
  ingest(pixels: RgbaImage, opts: IngestOptions): Promise<FrameInfo>;
  /** 영역(프레임 좌표) ORB 대조. 결과 좌표는 프레임 기준 */
  match(
    id: number,
    rect: Rect,
    kind: TemplateKindName,
    params?: Partial<MatchParams>,
  ): Promise<CandidateGroup[]>;
  /** 돌파 읽기. slack(그림 크기 비율)을 주면 근처를 찾아 읽는다 */
  limitBreaks(
    id: number,
    arts: readonly Rect[],
    spec: LimitBreakSpec,
    slack?: number,
  ): Promise<LimitBreakRead[]>;
  factorCards(id: number, rect: Rect, columns: number): Promise<FactorCardHit[]>;
  /** OCR용 이진화 이름 그림 */
  factorNames(
    id: number,
    cards: readonly Pick<FactorCardHit, 'name' | 'whiteText'>[],
  ): Promise<RgbaImage[]>;
  /** 썸네일 등: 영역을 잘라 폭 maxWidth 이하로 */
  crop(id: number, rect: Rect, maxWidth?: number): Promise<RgbaImage>;
  release(id: number): void;
  /**
   * 직전 프레임 기억(스크롤 기준)을 지운다(세션 시작). `keepCalibration`이면 위치 보정값은 남긴다
   * (같은 소스를 일시정지했다 재개할 때).
   */
  reset(opts?: { keepCalibration?: boolean }): void;
}

export interface AnalyzerDeps {
  matcher: FeatureMatcher;
  templates(kind: TemplateKindName): Promise<readonly OrbTemplateView[]>;
  /** 메모리에 둘 프레임 수(기본 3) */
  keep?: number;
}

const clampRect = (r: Rect, w: number, h: number): Rect => {
  const x = Math.max(0, Math.min(w - 1, Math.round(r.x)));
  const y = Math.max(0, Math.min(h - 1, Math.round(r.y)));
  return {
    x,
    y,
    width: Math.max(1, Math.min(w - x, Math.round(r.width))),
    height: Math.max(1, Math.min(h - y, Math.round(r.height))),
  };
};

/** 이보다 넓은 화면(폭/높이)에서 가운데 9:16 기둥을 게임 영역 후보로 시도한다 */
export const PILLAR_MIN_ASPECT = 0.7;
/** 기둥 탐색이 실패하면 이만큼 프레임을 쉬었다 다시 찾는다 */
const PILLAR_COOLDOWN = 4;
/** 고정한 기둥 영역이 이만큼 연속으로 판정에 실패하면 풀고 다시 찾는다 */
const LOCK_MISSES = 12;

/**
 * 가운데 9:16 기둥 후보: 높이 전체, 폭 = 높이 × 0.5625, 가운데 정렬에서 가로 ±3%(1% 간격) 이동. 가운데부터.
 */
export function pillarCandidates(area: Rect, aspect = 9 / 16): Rect[] {
  const w = Math.min(area.width, Math.round(area.height * aspect));
  const cx = area.x + (area.width - w) / 2;
  const out: Rect[] = [];
  for (const k of [0, -1, 1, -2, 2, -3, 3]) {
    const x = Math.round(cx + k * 0.01 * area.width);
    if (x < area.x || x + w > area.x + area.width) continue;
    out.push({ x, y: area.y, width: w, height: area.height });
  }
  return out;
}

/**
 * 세로 경계 대비(0~1): 영역 왼쪽·오른쪽 경계에서 바깥 열과 안쪽 열의 줄별 밝기 차 평균. 게임 가장자리에서 크다.
 */
export function edgeContrast(img: RgbaImage, r: Rect): number {
  const lum = (x: number, y: number) => {
    const o = (y * img.width + x) * 4;
    return img.data[o]! * 0.299 + img.data[o + 1]! * 0.587 + img.data[o + 2]! * 0.114;
  };
  /** 열 x-1과 x 사이 줄별 밝기 차의 평균(가장자리 밖이면 0) */
  const edge = (x: number) => {
    if (x <= 0 || x >= img.width) return 0;
    let s = 0;
    let n = 0;
    for (let y = r.y; y < r.y + r.height; y += 4) {
      s += Math.abs(lum(x - 1, y) - lum(x, y));
      n++;
    }
    return n ? s / n : 0;
  };
  return Math.min(1, (edge(r.x) + edge(r.x + r.width)) / 2 / 255);
}

/** 게임 영역 폭이 이보다 작으면(에뮬레이터 가로 창 등) 대조·OCR 전에 확대한다 */
export const MIN_GAME_WIDTH = 1000;

export function createFrameAnalyzer(deps: AnalyzerDeps): FrameAnalyzer {
  const keep = deps.keep ?? 3;
  const frames = new Map<number, RgbaImage>();
  /** 프레임별 확대 배율(게임 영역 폭 기준, 1 이상) */
  const upscale = new Map<number, number>();
  /** 이긴 기둥(또는 외부 후보) 영역: 프레임 크기별로 같은 소스 동안 고정 */
  const lockedArea = new Map<string, { area: Rect; misses: number }>();
  /** 기둥 탐색이 실패하면 몇 프레임 쉬고 다시 찾는다(비용) */
  let pillarCooldown = 0;
  /** 위치 보정값(소스 동안 재사용) */
  const calibration = new Map<string, Calibration | null>();
  let nextId = 1;
  let prev: {
    kind: ScreenKind;
    profileId: string | null;
    sample: GrayImage & { scale: number };
    list: Rect;
  } | null = null;

  const get = (id: number) => {
    const f = frames.get(id);
    if (!f) throw new Error(`frame ${id} released`);
    return f;
  };

  return {
    async ingest(pixels, opts) {
      const id = nextId++;
      frames.set(id, pixels);
      for (const k of [...frames.keys()])
        if (frames.size > keep && k !== id) {
          frames.delete(k);
          upscale.delete(k);
        }
      const full: Rect = { x: 0, y: 0, width: pixels.width, height: pixels.height };
      type Pick = {
        area: Rect;
        profile: ScreenProfile | null;
        kind: ScreenKind;
        layout: ScreenLayout | null;
        score: number;
      };
      const tryArea = (area: Rect): Pick => {
        const profile = resolveProfile(opts.profiles, area.width, area.height);
        const c = classifyScreen(pixels, area, profile);
        let score = c.score ?? 0;
        // 기준 띠가 실제로 보이면 가산(영역이 맞을수록 많이 찾힌다)
        if (c.layout?.landmarks)
          for (const lm of c.layout.landmarks) if (findLandmark(pixels, area, lm)) score += 10;
        return { area, profile, kind: c.kind, layout: c.layout, score };
      };
      /** 판정된 쪽 중 점수가 높은 것, 없으면 프로필이 있는 쪽, 그다음 앞의 것 */
      const better = (a: Pick | null, b: Pick): Pick => {
        if (!a) return b;
        if (b.kind !== 'other' && (a.kind === 'other' || b.score > a.score)) return b;
        if (a.kind === 'other' && b.kind === 'other' && !a.profile && b.profile) return b;
        return a;
      };
      const sizeKey = `${pixels.width}x${pixels.height}`;
      let pick: Pick | null = null;
      if (opts.manualArea) {
        pick = tryArea(clampRect(normRect(opts.manualArea, full), pixels.width, pixels.height));
      } else {
        // 고정된 기둥 영역이 있으면 먼저(같은 소스 동안)
        const locked = lockedArea.get(sizeKey);
        if (locked) {
          const p = tryArea(locked.area);
          if (p.kind !== 'other') {
            locked.misses = 0;
            pick = p;
          } else if (++locked.misses >= LOCK_MISSES) lockedArea.delete(sizeKey);
        }
        if (!pick || pick.kind === 'other') {
          const auto = detectGameArea(pixels);
          const extra = (opts.areaCandidates ?? []).map((r) =>
            clampRect(normRect(r, full), pixels.width, pixels.height),
          );
          let best: Pick | null = pick;
          let fromExtra = false;
          for (const area of [auto, full]) {
            best = better(best, tryArea(area));
            if (best.kind !== 'other') break;
          }
          for (const area of extra) {
            const p = tryArea(area);
            const b = better(best, p);
            if (b === p) fromExtra = true;
            best = b;
          }
          // 넓은 화면(폴더블 펼침·태블릿)에서 가운데 9:16 기둥: 배경 아트로 여백을 채워 자동 자르기가 못 걷는 경우
          const wide = [auto, full].find((a) => a.width / a.height > PILLAR_MIN_ASPECT);
          if (best && best.kind === 'other' && wide && !opts.manualArea) {
            if (pillarCooldown > 0) pillarCooldown--;
            else {
              let won = false;
              for (const area of pillarCandidates(wide)) {
                const p = tryArea(area);
                // 같은 점수면 좌우 경계가 실제 게임 가장자리(배경 아트와 UI가 갈리는 곳)에 가까운 쪽
                if (p.kind !== 'other') p.score += edgeContrast(pixels, area) * 9;
                const b = better(best, p);
                if (b === p) won = true;
                best = b;
              }
              if (won) fromExtra = true;
              else pillarCooldown = PILLAR_COOLDOWN;
            }
          }
          if (best && fromExtra && best.kind !== 'other')
            lockedArea.set(sizeKey, { area: best.area, misses: 0 });
          pick = best;
        }
      }
      const { area, profile, kind } = pick!;
      const screenCandidates = opts.diagnostics
        ? explainScreen(pixels, area, profile, { isOverride: isOverrideLayout }).slice(0, 4)
        : undefined;
      // 위치 보정(기준 띠): 한 번 맞춘 값은 같은 소스(같은 영역 크기·프로필·화면 종류) 동안 재사용
      let layout = pick!.layout;
      if (layout?.landmarks?.length) {
        const key = `${area.width}x${area.height}|${profile?.id}|${kind}|${profile?.screens.indexOf(layout)}`;
        let cal = calibration.get(key);
        if (cal === undefined) {
          cal = calibrateLayout(pixels, area, layout);
          // 못 찾으면 다음 프레임에서 다시 시도(null은 기억하지 않음)
          if (cal) calibration.set(key, cal);
        }
        if (cal) layout = applyCalibration(layout, cal);
      }
      upscale.set(id, Math.min(3, Math.max(1, MIN_GAME_WIDTH / area.width)));
      const list = layout?.list
        ? clampRect(normRect(layout.list, area), pixels.width, pixels.height)
        : null;
      let scroll: FrameInfo['scroll'] = null;
      if (list) {
        const sample = scrollSample(pixels, list);
        if (
          prev &&
          prev.kind === kind &&
          prev.profileId === (profile?.id ?? null) &&
          prev.sample.width === sample.width &&
          prev.sample.height === sample.height
        ) {
          const e: ScrollEstimate = estimateScroll(prev.sample, sample);
          scroll = { dy: e.dy / sample.scale, ok: e.ok, error: e.error };
        }
        prev = { kind, profileId: profile?.id ?? null, sample, list };
      } else prev = null;
      return {
        id,
        width: pixels.width,
        height: pixels.height,
        area,
        profileId: profile?.id ?? null,
        kind,
        layout,
        list,
        scroll,
        ...(screenCandidates ? { candidates: screenCandidates } : {}),
      };
    },
    async match(id, rect, kind, params) {
      const img = get(id);
      const r = clampRect(rect, img.width, img.height);
      const templates = await deps.templates(kind);
      const k = upscale.get(id) ?? 1;
      let crop = cropRgba(img, r);
      if (k > 1.05)
        crop = resizeRgba(crop, Math.round(crop.width * k), Math.round(crop.height * k));
      const f = crop.width / r.width;
      const res = await deps.matcher.match(crop, templates, params ? { params } : {});
      return res.groups.map((g) => ({
        x: g.x / f + r.x,
        y: g.y / f + r.y,
        hits: g.hits.map((h) => ({ ...h, x: h.x / f + r.x, y: h.y / f + r.y })),
      }));
    },
    async limitBreaks(id, arts, spec, slack = 0) {
      const img = get(id);
      return arts.map((a) =>
        slack > 0 ? readLimitBreakNear(img, a, spec, slack) : readLimitBreak(img, a, spec),
      );
    },
    async factorCards(id, rect, columns) {
      const img = get(id);
      return findFactorCards(img, clampRect(rect, img.width, img.height), columns);
    },
    async factorNames(id, cards) {
      const img = get(id);
      const k = upscale.get(id) ?? 1;
      return cards.map((c) =>
        binarizeFactorName(img, clampRect(c.name, img.width, img.height), c.whiteText, 2 * k),
      );
    },
    async crop(id, rect, maxWidth = 96) {
      const img = get(id);
      const c = cropRgba(img, clampRect(rect, img.width, img.height));
      if (c.width <= maxWidth) return c;
      return resizeRgba(c, maxWidth, Math.max(1, Math.round((c.height * maxWidth) / c.width)));
    },
    release(id) {
      frames.delete(id);
      upscale.delete(id);
    },
    reset(o) {
      prev = null;
      frames.clear();
      upscale.clear();
      if (!o?.keepCalibration) {
        calibration.clear();
        lockedArea.clear();
      }
      pillarCooldown = 0;
    },
  };
}
