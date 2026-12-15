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
   * 게임 영역 후보(정규화, 프레임 기준)를 더한다. 예: 안드로이드(T19)가 아는 검은 띠 없는 필러박스 영역.
   * 자동 자르기·전체 프레임과 같은 판정 점수로 겨루고, 이기면 같은 소스 동안 고정한다.
   * (넓은 화면 자체는 가로 기준점 레이아웃으로 처리한다. 기둥으로 자르면 가장자리에 붙은 UI가 잘린다)
   */
  areaCandidates?: readonly NormRect[];
  /**
   * 프레임에 찍힌 앱 자신의 오버레이(정규화, 프레임 기준). 화면 판정에서 이와 겹치는 탐침을 빼고,
   * FrameInfo.occlusions(프레임 좌표)로 인식기에 넘긴다.
   */
  occlusions?: readonly NormRect[];
  /**
   * 프레임 흐름 이름(파이프라인마다 하나). 한 분석기(같은 비전 Worker)를 가져오기·육성 도우미 파이프라인이 함께 쓸 때
   * 스크롤 기준(직전 목록 프레임)과 프레임 보관을 흐름마다 따로 둔다. 없으면 '' 하나
   */
  stream?: string;
}

export type AreaSource = 'manual' | 'locked' | 'auto' | 'full' | 'candidate';

export interface FrameInfo {
  id: number;
  width: number;
  height: number;
  /** 게임 영역(프레임 좌표) */
  area: Rect;
  /** 게임 영역을 어디서 얻었나(진단): 사용자 지정·고정된 후보·자동 자르기·전체 프레임·외부 후보 */
  areaFrom?: AreaSource;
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
  /** 앱 자신의 오버레이(프레임 좌표, IngestOptions.occlusions가 있을 때만). 인식기는 이와 겹치는 카드를 읽지 않는다 */
  occlusions?: Rect[];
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
  reset(opts?: { keepCalibration?: boolean; stream?: string }): void;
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

/** 고정한 외부 후보 영역이 이만큼 연속으로 판정에 실패하면 풀고 다시 찾는다 */
const LOCK_MISSES = 12;

/** 게임 영역 폭이 이보다 작으면(에뮬레이터 가로 창 등) 대조·OCR 전에 확대한다 */
export const MIN_GAME_WIDTH = 1000;

export function createFrameAnalyzer(deps: AnalyzerDeps): FrameAnalyzer {
  const keep = deps.keep ?? 3;
  const frames = new Map<number, RgbaImage>();
  /** 프레임별 확대 배율(게임 영역 폭 기준, 1 이상) */
  const upscale = new Map<number, number>();
  /** 보유 말 카드 대조용 확대 배율(게임 열 폭 기준) */
  const cardUpscale = new Map<number, number>();
  /** 이긴 외부 후보 영역: 프레임 크기별로 같은 소스 동안 고정 */
  const lockedArea = new Map<string, { area: Rect; misses: number }>();
  /** 위치 보정값(소스 동안 재사용) */
  const calibration = new Map<string, Calibration | null>();
  let nextId = 1;
  type Prev = {
    kind: ScreenKind;
    profileId: string | null;
    sample: GrayImage & { scale: number; scaleY: number };
    list: Rect;
  };
  /**
   * 흐름별 스크롤 기준. 흐름을 하나로 두면 두 파이프라인이 같은 프레임을 차례로 넣을 때 서로의 직전 프레임과 비교해
   * 이동량이 0으로 나왔다(APK 111: 스크롤 뒤 dy=0, 새 카드 대조 안 됨)
   */
  const prevByStream = new Map<string, Prev>();
  /** 프레임 id → 흐름 */
  const frameStream = new Map<number, string>();

  const get = (id: number) => {
    const f = frames.get(id);
    if (!f) throw new Error(`frame ${id} released`);
    return f;
  };

  return {
    async ingest(pixels, opts) {
      const id = nextId++;
      const stream = opts.stream ?? '';
      let prev = prevByStream.get(stream) ?? null;
      frames.set(id, pixels);
      frameStream.set(id, stream);
      // 보관 상한은 흐름마다(다른 파이프라인이 쓰는 중인 프레임을 지우지 않게)
      const mine = [...frames.keys()].filter((k) => frameStream.get(k) === stream);
      for (const k of mine)
        if (mine.length - (mine.indexOf(k) + 1) >= keep && k !== id) {
          frames.delete(k);
          frameStream.delete(k);
          upscale.delete(k);
          cardUpscale.delete(k);
        }
      const full: Rect = { x: 0, y: 0, width: pixels.width, height: pixels.height };
      const occluded = (opts.occlusions ?? []).map((r) =>
        clampRect(normRect(r, full), pixels.width, pixels.height),
      );
      type Pick = {
        area: Rect;
        profile: ScreenProfile | null;
        kind: ScreenKind;
        layout: ScreenLayout | null;
        score: number;
        from: AreaSource;
      };
      const tryArea = (area: Rect, from: AreaSource): Pick => {
        const profile = resolveProfile(opts.profiles, area.width, area.height);
        const c = classifyScreen(pixels, area, profile, occluded.length ? { occluded } : {});
        let score = c.score ?? 0;
        // 기준 띠가 실제로 보이면 가산(영역이 맞을수록 많이 찾힌다)
        if (c.layout?.landmarks)
          for (const lm of c.layout.landmarks) if (findLandmark(pixels, area, lm)) score += 10;
        return { area, profile, kind: c.kind, layout: c.layout, score, from };
      };
      /** 판정된 쪽 중 점수가 높은 것, 없으면 프로필이 있는 쪽, 그다음 앞의 것 */
      const better = (a: Pick | null, b: Pick): Pick => {
        if (!a) return b;
        if (b.kind !== 'other' && (a.kind === 'other' || b.score > a.score)) return b;
        if (a.kind === 'other' && b.kind === 'other' && !a.profile && b.profile) return b;
        return a;
      };
      const sizeKey = `${stream}|${pixels.width}x${pixels.height}`;
      let pick: Pick | null = null;
      if (opts.manualArea) {
        pick = tryArea(
          clampRect(normRect(opts.manualArea, full), pixels.width, pixels.height),
          'manual',
        );
      } else {
        // 고정된 외부 후보 영역이 있으면 먼저(같은 소스 동안)
        const locked = lockedArea.get(sizeKey);
        if (locked) {
          const p = tryArea(locked.area, 'locked');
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
          for (const [area, from] of [
            [auto, 'auto'],
            [full, 'full'],
          ] as const) {
            best = better(best, tryArea(area, from));
            if (best.kind !== 'other') break;
          }
          for (const area of extra) {
            const p = tryArea(area, 'candidate');
            const b = better(best, p);
            if (b === p) fromExtra = true;
            best = b;
          }
          if (best && fromExtra && best.kind !== 'other')
            lockedArea.set(sizeKey, { area: best.area, misses: 0 });
          pick = best;
        }
      }
      const { area, profile, kind } = pick!;
      const screenCandidates = opts.diagnostics
        ? // 전부 넘긴다(육성 도우미는 육성 화면 후보를 따로 본다: 앞 4개만 두면 실기기에서 training-start가 빠졌다)
          explainScreen(pixels, area, profile, { isOverride: isOverrideLayout })
        : undefined;
      // 위치 보정(기준 띠): 한 번 맞춘 값은 같은 소스(같은 영역 크기·프로필·화면 종류) 동안 재사용
      let layout = pick!.layout;
      if (layout?.landmarks?.length) {
        const key = `${stream}|${area.width}x${area.height}|${profile?.id}|${kind}|${profile?.screens.indexOf(layout)}`;
        let cal = calibration.get(key);
        if (cal === undefined) {
          cal = calibrateLayout(pixels, area, layout);
          // 못 찾으면 다음 프레임에서 다시 시도(null은 기억하지 않음)
          if (cal) calibration.set(key, cal);
        }
        if (cal) layout = applyCalibration(layout, cal);
      }
      upscale.set(id, Math.min(3, Math.max(1, MIN_GAME_WIDTH / area.width)));
      // 넓은 화면은 게임이 높이 기준 9:16 열로 그려진다: 보유 말 카드(작은 정사각 그림)는 그 열 폭 기준으로 키워야
      // 대조가 된다(폴드 펼침 720폭: 16 → 22/25장). 서포트는 돌파 읽기 자리가 흔들려 예전 배율을 쓴다
      const gameWidth = Math.min(area.width, area.height * (9 / 16));
      cardUpscale.set(id, Math.min(3, Math.max(1, MIN_GAME_WIDTH / gameWidth)));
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
          // 세로 이동은 세로 축척으로(표본 높이 반올림 때문에 가로 축척과 조금 다르다)
          scroll = { dy: e.dy / sample.scaleY, ok: e.ok, error: e.error };
        }
        prev = { kind, profileId: profile?.id ?? null, sample, list };
        prevByStream.set(stream, prev);
      } else prevByStream.delete(stream);
      return {
        id,
        width: pixels.width,
        height: pixels.height,
        area,
        areaFrom: pick!.from,
        profileId: profile?.id ?? null,
        kind,
        layout,
        list,
        scroll,
        ...(screenCandidates ? { candidates: screenCandidates } : {}),
        ...(occluded.length ? { occlusions: occluded } : {}),
      };
    },
    async match(id, rect, kind, params) {
      const img = get(id);
      const r = clampRect(rect, img.width, img.height);
      const templates = await deps.templates(kind);
      const k = (kind === 'cards' ? cardUpscale : upscale).get(id) ?? 1;
      let crop = cropRgba(img, r);
      if (k > 1.05)
        crop = resizeRgba(crop, Math.round(crop.width * k), Math.round(crop.height * k));
      const f = crop.width / r.width;
      const res = await deps.matcher.match(crop, templates, params ? { params } : {});
      return res.groups.map((g) => ({
        x: g.x / f + r.x,
        y: g.y / f + r.y,
        hits: g.hits.map((h) => ({
          ...h,
          x: h.x / f + r.x,
          y: h.y / f + r.y,
          // 카드 사각형도 프레임 좌표로(확대한 조각 좌표 그대로 두지 않는다)
          ...(h.box
            ? {
                box: {
                  x: h.box.x / f + r.x,
                  y: h.box.y / f + r.y,
                  width: h.box.width / f,
                  height: h.box.height / f,
                },
              }
            : {}),
        })),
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
      frameStream.delete(id);
      upscale.delete(id);
      cardUpscale.delete(id);
    },
    reset(o) {
      if (o?.stream !== undefined) {
        // 그 흐름만 비운다(다른 파이프라인의 스크롤 기준·프레임은 그대로)
        prevByStream.delete(o.stream);
        for (const [k, st] of frameStream)
          if (st === o.stream) {
            frames.delete(k);
            frameStream.delete(k);
            upscale.delete(k);
            cardUpscale.delete(k);
          }
      } else {
        prevByStream.clear();
        frames.clear();
        frameStream.clear();
        upscale.clear();
        cardUpscale.clear();
      }
      // 위치 보정·고정 영역도 흐름마다(키 앞에 흐름 이름): 한 파이프라인이 시작해도 다른 파이프라인의 보정값은 남는다
      if (!o?.keepCalibration) {
        if (o?.stream !== undefined) {
          const pre = `${o.stream}|`;
          for (const k of [...calibration.keys()]) if (k.startsWith(pre)) calibration.delete(k);
          for (const k of [...lockedArea.keys()]) if (k.startsWith(pre)) lockedArea.delete(k);
        } else {
          calibration.clear();
          lockedArea.clear();
        }
      }
    },
  };
}
