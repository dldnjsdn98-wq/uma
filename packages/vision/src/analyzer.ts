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
import { rescale, type FeatureMatcher, type MatchParams, type OrbTemplateView } from './orb.ts';
import { binarizeFactorName, findFactorCards, type FactorCardHit } from './factor.ts';
import { findFactorRows } from './factor-rows.ts';
import { explainScreen, type ScreenCandidate } from './screen.ts';
import { applyCalibration, calibrateLayout, isOverrideLayout, type Calibration } from './layout.ts';
import { estimateScroll, scrollSample, type ScrollSample } from './track.ts';
import { createAreaPicker, type AreaPick, type AreaSource } from './area-picker.ts';
import { clampRect, frameRect } from './frame-rect.ts';
import { createFrameStore } from './frame-store.ts';
import { createStreamMemory } from './stream-memory.ts';

export type { AreaSource } from './area-picker.ts';

export type TemplateKindName = 'cards' | 'supports' | 'low-supports';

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
  /** kind가 'other'이고 앱 오버레이가 가르는 자리를 가려 정하지 못했을 때만: 그럴 수 있는 화면 종류들 */
  blocked?: ScreenKind[];
  /**
   * kind가 'other'이고 앱 오버레이가 있을 때만: 가리지 않은 탐침은 모두 맞는데 나머지가 가려 정하지 못한 화면 종류들(D488).
   * 하나만 맞은 것도 넣으므로 `blocked`보다 약한 근거다. 없으면 칸이 없다
   */
  partial?: ScreenKind[];
  /**
   * kind가 'other'이고 앱 오버레이가 있을 때만: 가리지 않은 탐침이 틀려 아닌 것이 분명한 화면 종류들(D488). 탐침이 모두 가린
   * 종류는 `partial`에도 여기에도 없다. 영역 후보가 여럿이면 모두에서 아닌 것만 넣는다
   */
  ruledOut?: ScreenKind[];
  /** 개발용 판정 진단(IngestOptions.diagnostics일 때만): 화면 후보별 탐침 결과, 맞은 비율 순 최대 4개 */
  candidates?: ScreenCandidate[];
}

export interface FrameAnalyzer {
  ingest(pixels: RgbaImage, opts: IngestOptions): Promise<FrameInfo>;
  /** 영역(프레임 좌표) ORB 대조. 결과 좌표는 프레임 기준. signal로 취소하면 대조를 멈춘다 */
  match(
    id: number,
    rect: Rect,
    kind: TemplateKindName,
    params?: Partial<MatchParams>,
    signal?: AbortSignal,
  ): Promise<CandidateGroup[]>;
  /** 돌파 읽기. slack(그림 크기 비율)을 주면 근처를 찾아 읽는다 */
  limitBreaks(
    id: number,
    arts: readonly Rect[],
    spec: LimitBreakSpec,
    slack?: number,
  ): Promise<LimitBreakRead[]>;
  /** 인자 카드. 1열이면 한 줄 목록(이름 왼쪽, 별 오른쪽)으로 읽는다(FAC-11) */
  factorCards(id: number, rect: Rect, columns: number): Promise<FactorCardHit[]>;
  /** OCR용 이진화 이름 그림 */
  factorNames(
    id: number,
    cards: readonly Pick<FactorCardHit, 'name' | 'whiteText' | 'whiteMin' | 'background'>[],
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

/** 게임 영역 폭이 이보다 작으면(에뮬레이터 가로 창 등) 대조·OCR 전에 확대한다 */
export const MIN_GAME_WIDTH = 1000;

/** 영역 폭을 MIN_GAME_WIDTH로 키우는 배율(1~3) */
const upscaleFor = (gameWidth: number): number =>
  Math.min(3, Math.max(1, MIN_GAME_WIDTH / gameWidth));

/** 위치 보정(기준 띠): 한 번 맞춘 값은 같은 소스(같은 영역 크기·프로필·화면 종류) 동안 재사용 */
function createCalibrator() {
  const known = createStreamMemory<Calibration>();
  return {
    apply(pixels: RgbaImage, stream: string, pick: AreaPick): ScreenLayout | null {
      const { area, profile, kind, layout } = pick;
      if (!layout?.landmarks?.length) return layout;
      const key = `${area.width}x${area.height}|${profile?.id}|${kind}|${profile?.screens.indexOf(layout)}`;
      let cal = known.get(stream, key) ?? null;
      if (!cal) {
        cal = calibrateLayout(pixels, area, layout);
        // 못 찾으면 다음 프레임에서 다시 시도(null은 기억하지 않음)
        if (cal) known.set(stream, key, cal);
      }
      return cal ? applyCalibration(layout, cal) : layout;
    },
    clear: (stream?: string) => known.clear(stream),
  };
}

/**
 * 흐름별 스크롤 기준(직전 목록 프레임). 흐름을 하나로 두면 두 파이프라인이 같은 프레임을 차례로 넣을 때 서로의 직전
 * 프레임과 비교해 이동량이 0으로 나왔다(APK 111: 스크롤 뒤 dy=0, 새 카드 대조 안 됨)
 */
function createScrollTracker() {
  type Prev = {
    kind: ScreenKind;
    profileId: string | null;
    sample: ScrollSample;
  };
  const prevByStream = new Map<string, Prev>();
  return {
    /** 직전 같은 화면 프레임 대비 이동량을 구하고 이 프레임을 다음 기준으로 둔다. 목록이 없으면 기준을 지운다 */
    next(
      pixels: RgbaImage,
      stream: string,
      cur: { kind: ScreenKind; profileId: string | null; list: Rect | null },
      occluded: readonly Rect[],
    ): FrameInfo['scroll'] {
      if (!cur.list) {
        prevByStream.delete(stream);
        return null;
      }
      const prev = prevByStream.get(stream);
      const { kind, profileId } = cur;
      const sample = scrollSample(pixels, cur.list, undefined, occluded);
      prevByStream.set(stream, { kind, profileId, sample });
      if (
        !prev ||
        prev.kind !== kind ||
        prev.profileId !== profileId ||
        prev.sample.width !== sample.width ||
        prev.sample.height !== sample.height
      )
        return null;
      const e = estimateScroll(prev.sample, sample);
      // 세로 이동은 세로 축척으로(표본 높이 반올림 때문에 가로 축척과 조금 다르다)
      return { dy: e.dy / sample.scaleY, ok: e.ok, error: e.error };
    },
    clear(stream?: string): void {
      if (stream === undefined) prevByStream.clear();
      else prevByStream.delete(stream);
    },
  };
}

export function createFrameAnalyzer(deps: AnalyzerDeps): FrameAnalyzer {
  const frames = createFrameStore(deps.keep ?? 3);
  const areas = createAreaPicker();
  const calibrator = createCalibrator();
  const scrolls = createScrollTracker();
  let nextId = 1;

  return {
    async ingest(pixels, opts) {
      const id = nextId++;
      const stream = opts.stream ?? '';
      const occluded = (opts.occlusions ?? []).map((r) => frameRect(r, pixels));
      const pick = areas.pick(pixels, { ...opts, occluded, stream });
      const { area, profile, kind } = pick;
      const candidates = opts.diagnostics
        ? // 전부 넘긴다(육성 도우미는 육성 화면 후보를 따로 본다: 앞 4개만 두면 실기기에서 training-start가 빠졌다)
          explainScreen(pixels, area, profile, { isOverride: isOverrideLayout, occluded })
        : undefined;
      const layout = calibrator.apply(pixels, stream, pick);
      frames.add(id, {
        pixels,
        stream,
        upscale: upscaleFor(area.width),
        // 넓은 화면은 게임이 높이 기준 9:16 열로 그려진다: 보유 말 카드(작은 정사각 그림)는 그 열 폭 기준으로 키워야
        // 대조가 된다(폴드 펼침 720폭: 16 → 22/25장). 서포트는 돌파 읽기 자리가 흔들려 예전 배율을 쓴다
        cardUpscale: upscaleFor(Math.min(area.width, area.height * (9 / 16))),
      });
      const list = layout?.list ? frameRect(layout.list, pixels, area) : null;
      const profileId = profile?.id ?? null;
      const scroll = scrolls.next(pixels, stream, { kind, profileId, list }, occluded);
      return {
        id,
        width: pixels.width,
        height: pixels.height,
        area,
        areaFrom: pick.from,
        profileId,
        kind,
        layout,
        list,
        scroll,
        ...(candidates ? { candidates } : {}),
        ...(occluded.length ? { occlusions: occluded } : {}),
        ...(pick.blocked ? { blocked: pick.blocked } : {}),
        ...(pick.partial ? { partial: pick.partial } : {}),
        ...(pick.ruledOut ? { ruledOut: pick.ruledOut } : {}),
      };
    },
    async match(id, rect, kind, params, signal) {
      const { pixels: img, upscale, cardUpscale } = frames.get(id);
      const r = clampRect(rect, img);
      const templates = await deps.templates(kind);
      const k = Math.max(
        kind === 'cards' ? cardUpscale : upscale,
        Math.min(3, (params?.minWidth ?? 0) / r.width),
      );
      let crop = cropRgba(img, r);
      if (k > 1.05)
        crop = resizeRgba(crop, Math.round(crop.width * k), Math.round(crop.height * k));
      const f = crop.width / r.width;
      const res = await deps.matcher.match(crop, templates, {
        ...(params ? { params } : {}),
        ...(signal ? { signal } : {}),
      });
      return res.groups.map((g) => rescale(g, f, r));
    },
    async limitBreaks(id, arts, spec, slack = 0) {
      const { pixels: img } = frames.get(id);
      return arts.map((a) =>
        slack > 0 ? readLimitBreakNear(img, a, spec, slack) : readLimitBreak(img, a, spec),
      );
    },
    async factorCards(id, rect, columns) {
      const { pixels: img } = frames.get(id);
      const r = clampRect(rect, img);
      return columns === 1 ? findFactorRows(img, r) : findFactorCards(img, r, columns);
    },
    async factorNames(id, cards) {
      const { pixels: img, upscale: k } = frames.get(id);
      return cards.map((c) => binarizeFactorName(img, clampRect(c.name, img), c, 2 * k));
    },
    async crop(id, rect, maxWidth = 96) {
      const { pixels: img } = frames.get(id);
      const c = cropRgba(img, clampRect(rect, img));
      if (c.width <= maxWidth) return c;
      return resizeRgba(c, maxWidth, Math.max(1, Math.round((c.height * maxWidth) / c.width)));
    },
    release: (id) => frames.release(id),
    reset(o) {
      // stream을 주면 그 흐름만 비운다(다른 파이프라인의 스크롤 기준·프레임·보정값은 그대로)
      const stream = o?.stream;
      scrolls.clear(stream);
      frames.clear(stream);
      areas.interrupt(stream);
      if (!o?.keepCalibration) {
        calibrator.clear(stream);
        areas.unlock(stream);
      }
    },
  };
}
