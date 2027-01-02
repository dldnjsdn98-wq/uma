/**
 * 게임 화면 실시간 인식(CAP, T04) 공유 계약. 데스크톱 창 캡처·웹 화면 공유·영상·이미지·안드로이드(T19)가
 * 같은 FrameSource를 내고, capture 파이프라인이 화면 종류를 판별해 등록된 ScreenRecognizer에 넘긴다.
 *
 * 프레임은 기기 안에서만 처리한다. 저장·전송하지 않는다(사용자가 스냅샷을 요청한 경우만 보관함에 남김).
 * DOM 타입을 쓰지 않는다(vision·Worker·Node 공용). 브라우저의 ImageBitmap은 FrameBitmap 모양을 만족한다.
 */
import { z } from 'zod';

/**
 * 화면 종류. 판별기가 하나를 고르고, 아무것도 맞지 않으면 'other'(대기).
 * T15(육성 HUD·이벤트)·T13(스킬 구입 상세)이 종류를 더할 때는 이 목록에 추가한다(계약 변경).
 */
export const SCREEN_KINDS = [
  /** 보유 우마무스메 목록(CAP-03) */
  'owned-cards',
  /** 서포트 카드 목록(CAP-04) */
  'support-list',
  /** 서포트 카드 상세(CAP-04 교차 확인) */
  'support-detail',
  /** 계승(인자) 상세(CAP-05) */
  'factor-detail',
  /** 재획득 `인자선택` 화면(회차마다 한 줄 목록, FAC-11) */
  'factor-reroll',
  /** 육성 끝의 `인자획득` 화면(본인의 결과 인자, 한 줄 목록, D504) */
  'factor-result',
  /** 스킬 구입 화면(판별만, 처리는 T13 SPB-02) */
  'skill-purchase',
  /** 육성 HUD(시기·남은 턴·스탯·스킬 Pt·의욕·체력, TRN-02) — T15 */
  'training-hud',
  /** 육성 이벤트 화면(제목·선택지, TRN-04) — T15 */
  'training-event',
  /** 힌트 획득 문구가 뜬 화면(TRN-03) — T15 */
  'training-hint',
  /** 육성 중 스킬 화면(스킬별 힌트 Lv·비용, TRN-03) — T15 */
  'training-skills',
  /** 육성 시작 확인 화면(육성마·서포트 6장·부모 2명, TRN-01) — T15 */
  'training-start',
  /** 그 밖의 화면(대기) */
  'other',
] as const;
export type ScreenKind = (typeof SCREEN_KINDS)[number];

/** RGBA 8비트 픽셀(ImageData와 같은 모양) */
export interface RgbaPixels {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
}

/** 브라우저 ImageBitmap과 같은 모양(Worker로 소유권을 넘길 수 있는 그림). 다 쓰면 close() */
export interface FrameBitmap {
  readonly width: number;
  readonly height: number;
  close(): void;
}

/** 프레임 하나. 소유권은 받는 쪽으로 넘어간다(다 쓰면 bitmap.close()). */
export interface Frame {
  /** 소스 안 순번(0부터) */
  index: number;
  /** 소스 기준 시각(ms). 실시간 캡처는 시작부터 지난 시간, 영상은 재생 위치 */
  at: number;
  width: number;
  height: number;
  pixels: FrameBitmap | RgbaPixels;
  /**
   * 찍을 때 우리 앱이 화면 앞에 있었는지(안드로이드). 전체 화면을 공유하면 우리 앱도 찍힌다. 없으면 앱이 찍힐 일이 없는
   * 소스다(데스크톱·웹·영상)
   */
  appInFront?: boolean;
}

export const isRgbaPixels = (p: Frame['pixels']): p is RgbaPixels =>
  'data' in p && (p as RgbaPixels).data != null;

export type FrameSourceKind = 'window' | 'display' | 'video' | 'images' | 'android';

/**
 * 프레임 공급원. **당겨 오는 방식**: 소비자가 다음 프레임을 요청할 때만 만든다(처리가 밀리면 중간 프레임은 버린다).
 * 저프레임(안드로이드·영상)과 세로 화면을 그대로 낸다. stop() 뒤 frames()는 끝난다.
 */
export interface FrameSource {
  readonly kind: FrameSourceKind;
  /** 표시용 이름(창 제목·파일 이름) */
  readonly label: string;
  frames(): AsyncIterable<Frame>;
  stop(): void;
  /**
   * 화면이 거의 안 바뀌어도 ms 동안은 프레임을 보내 달라는 요청(예: 목록이 멈춘 직후 바로 다시 읽을 때).
   * 초당 장수 제한은 그대로고, 시간이 지나면 저절로 원래대로 돌아간다. 스스로 거르지 않는 소스에는 없다.
   */
  passSimilar?(ms: number): void;
  /** 소스가 스스로 끝나면(창 닫힘·영상 끝·공유 중지) 부른다. 돌려준 함수로 구독을 끊는다. */
  onEnded?(cb: (reason: 'stopped' | 'ended' | 'error') => void): () => void;
}

/** 캡처할 수 있는 창·화면(데스크톱 창 선택 목록) */
export interface CaptureSourceInfo {
  id: string;
  name: string;
  kind: 'window' | 'screen';
  /** 미리보기 그림(data URL, 메모리에만). 없을 수 있다 */
  thumbnail?: string;
  /** 지난번에 고른 창이면 true */
  remembered?: boolean;
}

/** 프레임 안 사각형(정규화 0~1: x·width는 폭 기준, y·height는 높이 기준) */
export const NormRect = z.tuple([
  z.number().min(0).max(1),
  z.number().min(0).max(1),
  z.number().min(0).max(1),
  z.number().min(0).max(1),
]);
export type NormRect = z.infer<typeof NormRect>;

const Rgb = z.tuple([
  z.number().int().min(0).max(255),
  z.number().int().min(0).max(255),
  z.number().int().min(0).max(255),
]);

/**
 * 기준점(세로 배치 규칙). 게임은 화면비가 길어지면 UI를 위·아래로 벌리고 목록을 늘린다.
 * 좌표는 프로필 기준 비율(`ScreenProfile.aspect`)로 적고, 다른 화면비에서는 기준점에 맞춰 y·높이를 다시 계산한다
 * (가로는 늘 폭 비례). 폭 단위로 잰 거리를 유지한다:
 * - `top`: 위 가장자리에서의 거리 · `bottom`: 아래 가장자리에서의 거리 · `center`: 화면 가운데에서의 거리
 * - `fill`: 위 여백은 위 기준, 아래 여백은 아래 기준(목록처럼 늘어나는 영역)
 * - `scale`: 높이 비례(기준점 없음, 예전 동작) — 필드가 없으면 이것
 */
export const ANCHORS = ['top', 'bottom', 'center', 'fill', 'scale'] as const;
export const Anchor = z.enum(ANCHORS);
export type Anchor = z.infer<typeof Anchor>;

/**
 * 가로 기준점(선택). 기준 비율보다 **넓은** 화면(폴더블 펼침·태블릿)에서 게임은 높이에 맞춰 크기를 정하고
 * UI를 좌우 가장자리에 붙인다(Unity CanvasScaler Expand와 같은 방식). 그때 y·높이는 높이 비례, 폭은 높이 비례,
 * x는 기준점에서 **높이 단위** 거리를 유지한다:
 * - `left`: 왼쪽 가장자리에서의 거리 · `right`: 오른쪽 가장자리에서의 거리 · `center`: 가운데에서의 거리(기본)
 * 기준 비율보다 긴 화면에서는 쓰지 않는다(그때는 세로 기준점). 세로 기준점이 `scale`인 사각형은 넓은 화면에서도
 * 예전처럼 전체 비례다.
 */
export const ANCHORS_X = ['left', 'center', 'right'] as const;
export const AnchorX = z.enum(ANCHORS_X);
export type AnchorX = z.infer<typeof AnchorX>;

/**
 * 판별 탐침: 영역 평균색이 color에서 tolerance(채널별 최대 차) 안이면 맞음.
 * texture를 주면 영역 회색조 표준편차 조건(min·max)도 본다.
 */
export const ScreenProbe = z.object({
  at: NormRect,
  color: Rgb.optional(),
  tolerance: z.number().min(0).max(255).default(36),
  texture: z.object({ min: z.number().optional(), max: z.number().optional() }).optional(),
  /** 기준점(선택, 없으면 레이아웃의 anchors.default → scale) */
  anchor: Anchor.optional(),
  /** 가로 기준점(선택, 넓은 화면에서만. 없으면 레이아웃의 anchorsX.default → center) */
  anchorX: AnchorX.optional(),
  /**
   * 실제 화면에서 자리를 잰 화면비(폭/높이) 범위(선택). 이 범위 밖에서는 판정에 쓰지 않고
   * `ScreenLayout.unverified`로 옮겨 진단에만 쓴다. 없으면 모든 화면비에서 판정에 쓴다.
   */
  measured: z.tuple([z.number(), z.number()]).optional(),
});
export type ScreenProbe = z.infer<typeof ScreenProbe>;

/**
 * 보정 기준 요소(선택): 위치가 정해진 색 띠(헤더·하단 메뉴 등). 실제 화면에서 띠의 세로 중심을 찾아
 * 기대 위치와의 차이로 배율·오프셋을 스스로 맞춘다(띠 둘이면 배율+오프셋, 하나면 오프셋).
 * `at`은 띠 전체 사각형(기대 위치), 찾는 범위는 기대 위치 ± 높이 6%.
 */
export const ScreenLandmark = z.object({
  at: NormRect,
  color: Rgb,
  tolerance: z.number().min(0).max(255).default(40),
  anchor: Anchor.optional(),
  anchorX: AnchorX.optional(),
});
export type ScreenLandmark = z.infer<typeof ScreenLandmark>;

/** 서포트 돌파 표시(마름모 n개)의 위치와 색. 좌표는 카드 그림 사각형 기준 비율 */
export const LimitBreakSpec = z.object({
  /** 첫 마름모 중심(그림 왼쪽 위 기준, 그림 폭·높이 비율) */
  first: z.tuple([z.number(), z.number()]),
  /** 마름모 사이 간격(그림 폭 비율) */
  step: z.number(),
  /** 표본 반경(그림 폭 비율) */
  radius: z.number(),
  count: z.number().int().min(1).max(8).default(4),
  /** 켜진 마름모 색 후보 */
  lit: z.array(Rgb).min(1),
  /** 꺼진 마름모 색 */
  unlit: z.array(Rgb).min(1),
  tolerance: z.number().default(60),
});
export type LimitBreakSpec = z.infer<typeof LimitBreakSpec>;

/** 화면 종류 하나의 레이아웃 */
export const ScreenLayout = z.object({
  kind: z.enum(SCREEN_KINDS),
  /** 모두 맞아야 이 화면이다 */
  probes: z.array(ScreenProbe).min(1),
  /** 이 화면비에서 자리를 재지 않아 판정에 쓰지 않는 탐침. 프로필에 적지 않고 화면비로 옮길 때 채운다 */
  unverified: z.array(ScreenProbe).optional(),
  /** 스크롤되는 목록 영역(없으면 고정 화면) */
  list: NormRect.optional(),
  /** 목록 열 수(인자 2열 등) */
  columns: z.number().int().min(1).max(8).optional(),
  /** 목록 타일(카드 그림) 크기: 폭 비율, 세로/가로 비 */
  tile: z.object({ width: z.number(), aspect: z.number() }).optional(),
  /** 고정 화면의 카드 그림 영역(서포트 상세) */
  art: NormRect.optional(),
  limitBreak: LimitBreakSpec.optional(),
  /**
   * 이름 붙은 영역(T15): 글자(OCR)·막대·그림을 읽을 자리. 이름은 인식기가 정한다
   * (예: 육성 HUD의 'date'·'turns'·'stat0'~'stat4'·'pt'·'mood'·'energy').
   */
  regions: z.record(z.string(), NormRect).optional(),
  /**
   * 영역별 기준점(선택). `default`는 이 레이아웃에서 기준점을 따로 적지 않은 탐침·영역에 쓴다.
   * 없으면 모두 `scale`(예전 동작).
   */
  anchors: z
    .object({
      default: Anchor.optional(),
      list: Anchor.optional(),
      art: Anchor.optional(),
      regions: z.record(z.string(), Anchor).optional(),
    })
    .optional(),
  /** 가로 기준점(선택, 넓은 화면에서만). 모양은 anchors와 같다. 없으면 모두 `center` */
  anchorsX: z
    .object({
      default: AnchorX.optional(),
      list: AnchorX.optional(),
      art: AnchorX.optional(),
      regions: z.record(z.string(), AnchorX).optional(),
    })
    .optional(),
  /** 배율·오프셋 자동 보정 기준(선택) */
  landmarks: z.array(ScreenLandmark).optional(),
  /**
   * 목록 끝 표시(선택): 목록 안에 이 색 가로 띠가 보이면 그 아래 카드는 세지 않는다
   * (예: 보유 말 목록의 "미해방 육성 우마무스메" 구분 띠 아래 회색 카드는 보유가 아니다).
   * 한 줄에서 띠 색 픽셀이 minFraction 이상인 줄이 2줄 이상 이어지면 띠.
   */
  listStop: z
    .object({
      color: Rgb,
      tolerance: z.number().min(0).max(255).default(40),
      minFraction: z.number().min(0).max(1).default(0.6),
    })
    .optional(),
});
export type ScreenLayout = z.infer<typeof ScreenLayout>;

/** 해상도 비율 하나의 화면 프로필(좌표는 게임 영역 기준 정규화) */
export const ScreenProfile = z.object({
  id: z.string().min(1),
  label: z.string(),
  /** 폭/높이 */
  aspect: z.number().positive(),
  /** 비율 허용 오차(절대값) */
  tolerance: z.number().positive().default(0.03),
  screens: z.array(ScreenLayout).min(1),
  /**
   * 기준점 모델(선택): 이 프로필을 다른 화면비로 옮겨 쓸 수 있는 범위(폭/높이). 있으면 이 프로필이 기준이 되고,
   * 범위 안의 어떤 화면비에서도 기준점에 맞춰 계산한 레이아웃을 쓴다. 그 화면비에 맞는 다른 프로필이 있으면
   * 그 프로필의 화면을 먼저 시도한다(예외 덮어쓰기). 없으면 예전처럼 tolerance 안에서만 쓴다.
   */
  adapt: z.object({ min: z.number().positive(), max: z.number().positive() }).optional(),
});
export type ScreenProfile = z.infer<typeof ScreenProfile>;

/** 화면 프로필 데이터 파일(코드 수정 없이 게임 UI 변경에 맞춰 갱신) */
export const ScreenProfilesFile = z.object({
  schemaVersion: z.literal(1),
  /** 기준 게임 버전·작성일 등 메모 */
  meta: z.object({ note: z.string().optional(), updated: z.string().optional() }).default({}),
  profiles: z.array(ScreenProfile).min(1),
});
export type ScreenProfilesFile = z.infer<typeof ScreenProfilesFile>;

/** 인식 대상 */
export type RecognitionTarget = 'cards' | 'supports' | 'factors';

/** 후보의 대안(같은 자리에서 경쟁한 다른 id) */
export interface CandidateAlternative {
  id: string;
  /** 일치도 0~1 */
  score: number;
  /** 특징점 일치 수 등 원값 */
  count: number;
}

/** 인자 색 분류 후보 */
export type FactorColor = 'blue' | 'red' | 'green' | 'white';

/** 인자 상세(계승 탭)의 줄이 누구의 몇 번째 줄인지. 탭에는 본인, 부모, 조부모가 이어진다 */
export interface FactorOwner {
  /** 한 사람의 줄은 같은 값 */
  id: string;
  /** self: 이 화면의 본인. ancestor: 부모나 조부모. unknown: 스크롤이 끊겨 누구 것인지 모름 */
  role: 'self' | 'ancestor' | 'unknown';
  /** 초상으로 알아본 카드. 확실하지 않으면 null. 모르는 줄이면 그때 열려 있던 본인의 카드 */
  cardId: string | null;
  /**
   * cardId가 null일 때만: 초상과 비슷해 보이는 카드(D494). 캐릭터는 맞지만 의상은 틀릴 수 있어, 캐릭터 이름을 보일 때만 쓰고
   * 저장하지 않는다
   */
  guessId?: string;
  /** 모르는 줄을 읽을 때 열려 있던 본인의 id. 본인의 첫 줄을 보지 못했으면 없다 */
  self?: string;
  /** 그 사람의 목록에서 몇 번째 줄(0부터), 어느 열인지. 다시 읽은 같은 칸은 같은 값이다 */
  row: number;
  column: 0 | 1;
}

/**
 * 인식기가 내는 사건. 검토 패널(CAP-07)이 key로 모아 후보 목록을 만든다.
 * 같은 key의 사건이 다시 오면 갱신이다(일치도·돌파·다수결이 바뀜).
 */
export type RecognitionEvent =
  | { type: 'screen'; at: number; kind: ScreenKind; profileId: string | null }
  | {
      type: 'candidate';
      at: number;
      target: 'cards' | 'supports';
      /** 세션 안 고유(위치 추적으로 같은 카드면 같은 key) */
      key: string;
      /** 대표 후보가 첫 번째 */
      alternatives: CandidateAlternative[];
      /** 서포트 돌파(읽지 못하면 null). 카드는 undefined */
      limitBreak?: 0 | 1 | 2 | 3 | 4 | null;
      /** 돌파 읽기 표 수(다수결) */
      limitBreakVotes?: number;
      /** 그 카드를 본 프레임 썸네일(RGBA, 메모리에만) */
      thumb?: RgbaPixels;
      /** 몇 프레임에서 봤는지 */
      seen: number;
    }
  | {
      type: 'factor';
      at: number;
      key: string;
      /** 다수결 이름(사전 보정 후). 못 읽으면 null */
      name: string | null;
      /** 다수결 별 수 */
      stars: 1 | 2 | 3 | null;
      color: FactorColor | null;
      /** 고른 이름의 표, 고른 별의 표, 이름을 읽은 횟수. 별은 프레임마다 세어 이름보다 훨씬 많다 */
      votes: { name: number; stars: number; total: number };
      /** 프레임마다 다르게 읽혀 다수가 없으면 true */
      conflict: boolean;
      /** 읽은 원문(최다 순) */
      raw: string[];
      thumb?: RgbaPixels;
      /** 누구의 인자인지(인자 상세. 인자획득 화면은 늘 self). 목록을 더 보면 바뀔 수 있어, 바뀌면 같은 key로 다시 온다 */
      owner?: FactorOwner;
      /**
       * 이 칸의 높이(줄 간격 = 1, 처음 본 자리). key의 끝 번호를 뗀 것이 같은 칸끼리만 견줄 수 있다. 사람을 나누지 않는 읽기에만
       * 있다(D504)
       */
      line?: number;
    }
  | {
      /** 재획득 회차 하나에서 지금까지 읽은 줄 모두(FAC-11). 같은 key가 다시 오면 통째로 바꾼다 */
      type: 'factor-reroll';
      at: number;
      key: string;
      /**
       * 몇 번째 묶음(육성)으로 보이는지(1부터). 같은 쪽의 인자가 앞서 읽은 것과 다르거나 쪽 수가 달라지면 늘어난다.
       * 늘어나면 새 묶음인지 사용자에게 묻는다(저절로 합치거나 나누지 않는다)
       */
      set: number;
      /** 0 = `기존 인자`, n = `재획득 인자 n`. 제목을 읽지 못했거나 쪽 점과 어긋나면 null(사용자에게 묻는다) */
      round: number | null;
      /** 화면의 쪽 자리(0부터, 왼쪽부터)와 쪽 수 */
      page: { index: number; count: number };
      /** 읽은 줄. index 순서이고, 아직 못 본 줄은 빠져 있다 */
      rows: FactorRerollRow[];
      /** 목록 전체 줄 수(스크롤 막대로 잰 값). 아직 모르면 null */
      total: number | null;
      /** 맨 위부터 끝까지 모든 줄의 이름과 별을 읽었다. 사이가 비었거나 하나라도 못 읽었으면 false */
      complete: boolean;
      /** 돌아온 회차인데 앞서 읽은 줄이 화면에 없어, 같은 목록인지 몰라 읽지 않고 기다리는 중 */
      waiting?: boolean;
    }
  | { type: 'list-end'; at: number; target: RecognitionTarget }
  | TrainingRecognitionEvent
  | {
      /** 개체가 바뀐 듯함(부모·조부모 탭 전환 등): 새 개체로 나눌지 묻는다. 자동 분리하지 않음 */
      type: 'individual-change';
      at: number;
    };

/** 재획득 회차의 인자 한 줄(FAC-11) */
export interface FactorRerollRow {
  /** 목록에서 몇 번째 줄인지(0부터) */
  index: number;
  /** 다수결 이름. 사전에 맞는 이름이 없으면 읽은 글자 그대로(그때 sure는 false), 아무것도 못 읽었으면 null */
  name: string | null;
  /** 다수결 별 수. 못 읽었으면 null */
  stars: 1 | 2 | 3 | null;
  color: FactorColor | null;
  /** 이름이 사전과 똑같이 읽혔고, 이름과 별이 두 번 이상 같게 읽혔다. false면 확인이 필요하다 */
  sure: boolean;
  /** 읽은 원문(최다 순) */
  raw: string[];
  /** 줄 그림(RGBA, 메모리에만) */
  thumb?: RgbaPixels;
}

/** 스킬 화면에 보이는 한 줄(TRN-12) */
export interface TrainingSkillRow {
  /** 같은 줄의 `training-skill` 사건 key(힌트 Lv·필요 Pt는 그 사건에서) */
  key: string;
  /** 줄 자리(캡처한 프레임 전체 기준 정규화. 게임 영역 기준이 아니다) */
  rect: NormRect;
  /** 스킬 이름 원문(다수결). 아직 못 읽었으면 null. 스킬 대조는 domain */
  name: string | null;
  /**
   * 이름이 두 번 이상 같게 읽혀 믿을 만함. 목록 중간부터 추적을 시작하면 줄 간격이 어긋나 다른 글자를 읽을 수 있으니,
   * 자리를 쓰는 쪽은 이름이 스킬 사전과 확실히 맞은 줄만 쓴다(맞게 읽혔으면 이름 칸이 제자리다)
   */
  sure: boolean;
}

/**
 * 육성 화면 인식 사건(T15, TRN-01~04). 인식기는 화면의 글자·숫자·그림 대조 결과만 낸다.
 * 이벤트·스킬 DB 대조와 세션 상태 계산은 `@uma/domain/training`이 한다(안드로이드 T19도 같은 사건을 쓴다).
 * 같은 key가 다시 오면 갱신이다(표가 더 모임). 화면을 벗어났다 돌아오면 새 key.
 */
/** 훈련 다섯 가지(화면 순서) */
export const TRAINING_STATS = ['speed', 'stamina', 'power', 'guts', 'wit'] as const;
export type TrainingStat = (typeof TRAINING_STATS)[number];

/** 훈련 메뉴에서 고른 훈련에 있는 얼굴 하나(우정 게이지가 달린 것만) */
export interface TrainingPartner {
  /**
   * 얼굴 왼쪽 위의 유형 표시. 'none' = 표시가 없는 얼굴: 게이지는 있지만 덱의 서포트가 아닌 시나리오 인물이다(같은 인물이
   * 덱에 있으면 'friend'로 나온다). null = 표시는 있는데 못 읽음
   */
  type: TrainingStat | 'friend' | 'group' | 'none' | null;
  /** 우정 게이지 0~100. 막대 길이로 잰 값이라 몇쯤 어긋날 수 있다. 못 읽었으면 null */
  bond: number | null;
  /** 게이지의 색. 'max' = 막대 대신 MAX가 뜬 것(이때 bond 100). 모르는 색이거나 빈 게이지면 null */
  band: 'blue' | 'green' | 'orange' | 'max' | null;
  /** 얼굴 오른쪽 위의 `!`(이 훈련에서 힌트를 줄 수 있음). 그 자리만 버블 등에 가려졌으면 null */
  hint: boolean | null;
  /**
   * 얼굴 둘레의 무지개 테두리: 지금 이 훈련이 이 서포트와의 우정 훈련이다. 게이지 색이 아니라 이것으로 판단한다(그룹 카드는
   * 파랑·초록이어도 켜진다). 가려졌거나 또렷하지 않으면 null, 읽지 않았으면 칸이 없다
   */
  friendship?: boolean | null;
  /**
   * 얼굴 그림의 서명(T29). 누구인지는 모르고, `@uma/core`의 `sameFace`로 두 얼굴이 같은 인물인지만 안다. 유형 표시가 있는
   * 얼굴에만 있고, 가려졌거나 이어진 두 프레임이 다르면 칸이 없다. `training-menu`에만 있다. **기기 밖으로 내지 않는다**:
   * 육성 기록, 로그, 백업, AI에 보내는 내용에 넣지 않는다
   */
  face?: string;
  /**
   * 덱에 없는 시나리오 인물(`type: 'none'`)이 누구인지(B10a). 'director' = 아키카와 이사장. 이 얼굴의 `bond`가 그 인물의 우정
   * 게이지다. 칸이 없으면 다른 인물이거나 모르는 것이다: '이사장이 아니다'로 쓰지 않는다. 덱의 카드로 온 이사장
   * (`type: 'friend'`)에는 없고, `training-menu`에만 있다
   */
  npc?: 'director';
}

/** 시나리오 무인도의 훈련 메뉴에 보이는 값. 못 읽은 칸은 null */
export interface TrainingIsland {
  /** 이 훈련으로 오르는 건설 Pt("+75") */
  gain: number | null;
  /** 다음 목표(goal)까지 남은 Pt("앞으로 n pt"). 0 = 이 훈련으로 닿는다. 계획을 이미 채웠으면(done) null */
  left: number | null;
  /**
   * left가 어디까지인지. 'ticket' = 계획표의 파란 선(첫 섬 특훈권), 'plan' = 분홍 선(계획 완성). 줄의 색으로 안다.
   * 못 읽었거나 이미 채웠으면 null, 읽지 않았으면 칸이 없다
   */
  goal?: 'ticket' | 'plan' | null;
  /** 이미 계획을 채웠는지("계획 달성!"). 가려졌거나 못 읽었으면 null, 읽지 않았으면 칸이 없다 */
  done?: boolean | null;
  /** 평가회까지 남은 턴. 물음표로 나올 때도 null */
  evalTurns: number | null;
}

/** 시나리오 무인도의 육성 메인 화면에 보이는 건설 Pt(D385). 칸의 뜻은 `TrainingIsland`와 같다 */
export interface IslandMain {
  /** 다음 목표(goal)까지 남은 Pt("앞으로 n pt"). 못 읽었거나 이미 채웠으면(done) null */
  left: number | null;
  /** left가 어디까지인지. 'ticket' = 파란 줄(첫 섬 특훈권), 'plan' = 분홍 줄(계획 완성). 이미 채웠으면 null */
  goal: 'ticket' | 'plan' | null;
  /** 이미 계획을 채웠는지("계획 달성!") */
  done: boolean;
  /** 레이스에 나가면 오르는 건설 Pt([레이스] 단추의 "+21"). 표시가 없거나 못 읽었으면 null. 둘은 가르지 않는다 */
  raceGain: number | null;
}

/**
 * 시나리오 '무인도'의 훈련 메뉴 오른쪽 아래 [섬 특훈] 단추(TRN-13). 건설 계획(`TrainingIsland`)이 없는 때에도 보이므로 따로 둔다
 */
export interface IslandSpecial {
  /** 'locked' = 아직 잠김(회색 `?`), 'none' = 섬 특훈권이 없음(어두운 단추), 'ready' = 있음(밝은 단추). 장수는 모른다 */
  state: 'locked' | 'none' | 'ready';
  /**
   * 단추 위 `우정 n명`. 배지가 없으면 0. 'ready'가 아니면 게임이 보여 주지 않으므로 null이다(0명이라는 뜻이 아니다).
   * 배지는 반짝이므로 없다는 것은 여러 번 본 뒤에 정한다. 못 읽었으면 null
   */
  friends: number | null;
  /** 단추의 `!`(힌트). 'ready'가 아니거나 못 읽었으면 null */
  hint: boolean | null;
}

/** `training-hud`의 칸별 확인 횟수 */
export interface HudAgree {
  stats: number[];
  skillPt: number;
}

/**
 * 육성 HUD 위쪽의 `목표` 칸(TRN-13 4단계). 읽은 그대로다. 어느 레이스인지, 무엇이 모자란지는 domain이 해석한다.
 * 훈련 메뉴에서도 같은 자리에 보인다
 */
export interface HudGoal {
  /** 윗줄 원문(예: "팬을 5000명 모은다", "킨코상에서 3착 이내"). 못 읽었으면 null */
  text: string | null;
  /**
   * 아랫줄. 'done' = "목표 달성!", 'entry' = "출전 조건 달성!", 'short' = "달성 조건 앞으로 n명", 'none' = 아랫줄이 없음.
   * 무언가 적혀 있는데 모르면 null이다('none'이 아니다)
   */
  status: 'done' | 'entry' | 'short' | 'none' | null;
  /** 'short'일 때 모자란 팬 수. 못 읽었거나 다른 상태면 null */
  fansLeft: number | null;
}

/** 훈련 단추나 선택지 하나에 추천을 보일 자리(T26). 여기에 그려도 그 화면에서 읽는 값을 가리지 않는다 */
export interface TrainingSpot {
  /** 테두리를 그려도 되는 자리 */
  rect: NormRect;
  /** 표시 글자를 두어도 되는 자리 */
  tag: NormRect;
}

export type TrainingRecognitionEvent =
  | {
      type: 'training-hud';
      at: number;
      key: string;
      /** 시기 원문(예: "클래식급 4월 후반"). 해석은 domain */
      dateText: string | null;
      /** 남은 턴(표시될 때). 0 = 숫자 대신 '실전'이 적힌 날(레이스만 할 수 있다) */
      turnsLeft: number | null;
      /** 스피드·스태미나·파워·근성·지능 순. 못 읽은 칸은 null */
      stats: (number | null)[];
      skillPt: number | null;
      /** 의욕 원문(예: "최상") */
      moodText: string | null;
      /** 체력 막대 비율 0~100(보이는 경우) */
      energy: number | null;
      /**
       * 칸을 새로 글자 인식해서 지금 값이 연달아 같게 나온 횟수(스탯 순서·스킬 Pt). 그림이 그대로라 앞의 글자를 다시 쓴 것은
       * 세지 않는다. 크게 바뀐 값을 받아들일지 상태 계산이 이것으로 확인한다(D108). 없으면 알 수 없음
       */
      agree?: HudAgree;
      /** 위쪽의 `목표` 칸. 가려졌거나 둘 다 못 읽었으면 칸이 없다(= 모름) */
      goal?: HudGoal;
      /**
       * 육성 메인의 건설 Pt(D385). 무인도가 아니거나, 훈련 메뉴이거나, 이번 턴에 한 번도 못 읽었으면 칸이 없다(= 모름).
       * 이번 턴에 읽은 뒤 가려지면 읽은 값을 그대로 둔다
       */
      islandMain?: IslandMain;
      /**
       * 스탯 아래에 적힌 상한(T31). 스피드·스태미나·파워·근성·지능 순이고, 못 읽은 칸은 null이다. 한 칸도 못 읽었으면 칸이
       * 없다. 메인과 훈련 메뉴에서 읽고, 가려지면 앞에서 읽은 값을 둔다
       */
      statCaps?: (number | null)[];
      /**
       * 육성 메인의 [양호실]이 켜졌는지(T31). 메인이 아니거나, 가려졌거나, 알 수 없으면 칸이 없다(= 모름). 앞에서 읽은 것을 이어
       * 쓰지 않는다
       */
      infirmary?: boolean;
    }
  | {
      type: 'training-event';
      at: number;
      key: string;
      /** 다수결 제목 원문(정리 후). 못 읽으면 null */
      title: string | null;
      /** 읽은 제목 원문(최다 순) */
      titleRaw: string[];
      /** 화면 위에서부터 선택지 원문 */
      choices: string[];
      /** 제목 표: 득표/전체 */
      votes: { title: number; total: number };
      /**
       * 그 이벤트에 들어왔을 때의 체력(0~100)과 의욕 원문. 뜻은 `training-hud`와 같다. 가려졌거나 못 읽었으면 칸이 없다.
       * 제목과 선택지를 낸 뒤에 읽어 같은 key로 다시 낸다. 한 번 정해지면 결과로 체력이 바뀌어도 그 이벤트 동안 그대로다
       */
      energy?: number | null;
      moodText?: string | null;
    }
  | {
      type: 'training-hint';
      at: number;
      key: string;
      /** 다수결 문구 원문(예: "외장 탱크의 힌트 Lv이 올랐다!") */
      text: string | null;
      raw: string[];
      votes: { text: number; total: number };
    }
  | {
      type: 'training-skill';
      at: number;
      key: string;
      /** 스킬 이름 원문(다수결) */
      name: string | null;
      /** 화면의 힌트 Lv 표시(없으면 null) */
      hintLv: number | null;
      /** 표시된 필요 Pt */
      cost: number | null;
      /** Pt 자리에 '획득 완료' 표시가 있음(이미 배운 스킬). 그때 hintLv·cost는 null이다. 모르면 없음 */
      acquired?: boolean;
      raw: string[];
    }
  | {
      /**
       * 스킬 화면에 **지금 보이는 줄**과 그 자리(TRN-12). `training-skill`은 내용이 바뀔 때만 나와 스크롤 위치를 알 수
       * 없어 따로 둔다. 보이는 줄·자리·움직임이 바뀔 때마다 낸다. 화면을 벗어난 것은 `screen` 사건으로 안다
       */
      type: 'training-skill-rows';
      at: number;
      /** 목록이 움직이는 중. 자리를 믿을 수 없으므로 rows는 늘 비어 있다 */
      moving: boolean;
      /** 화면 위에서부터 온전히 보이는 줄 */
      rows: TrainingSkillRow[];
      /**
       * 화면 위쪽의 '현재 스킬 Pt'(B13). **고르기만 하고 아직 사지 않은 스킬의 몫도 이미 빠진 수**라, [리셋]하거나 그냥 나가면
       * 되돌아온다. 가려졌거나 못 읽었거나 목록이 움직이는 중이면 칸이 없다(= 모름. 0이 아니다)
       */
      skillPt?: number;
    }
  | {
      /**
       * 훈련 메뉴에서 고른 훈련의 상승량과 실패율(T21 2단계). 훈련을 고를 때마다 한 번 낸다: 같은 훈련을 다시 고르거나
       * 메뉴에 다시 들어오면 값이 같아도 새로 낸다. 못 읽은 칸이 나중에 읽히면 같은 key로 한 번 더 온다. 육성 기록에는
       * 상승량만 턴마다 하나로 모아 남긴다(D169)
       */
      type: 'training-menu';
      at: number;
      /** 훈련 메뉴에 들어온 뒤로 같은 값. 고른 훈련마다 다르다 */
      key: string;
      selected: TrainingStat;
      /**
       * 스피드·스태미나·파워·근성·지능 순. 표시가 없으면 0, 있는데 못 읽었으면 null. 큰 숫자 위의 작은 추가분(무인도)도 더한
       * 값이다. 추가분만 못 읽었으면 큰 숫자이고, 읽히면 같은 key로 다시 온다
       */
      gains: (number | null)[];
      /** 스킬 Pt 상승량. 규칙은 gains와 같다 */
      skillPt: number | null;
      /** 실패율 %. 못 읽었으면 null */
      failRate: number | null;
      /**
       * 고른 훈련에 있는, 우정 게이지가 달린 얼굴들. 화면 위에서부터(TRN-13 3단계). 아무도 없으면 빈 배열.
       * 얼굴 자리가 가려져 몇 명인지 알 수 없으면 칸이 없다
       */
      partners?: TrainingPartner[];
      /** 다섯 훈련 단추의 `!`(힌트). TRAINING_STATS 순. 가려진 단추는 null. 읽지 않았으면 칸이 없다 */
      hintButtons?: (boolean | null)[];
      /**
       * 다섯 훈련 단추 둘레의 무지개 테두리: 누르면 우정 훈련이다. 고르지 않은 단추에도 뜬다. TRAINING_STATS 순.
       * 가려졌거나 또렷하지 않으면 null. 테두리는 옅어졌다 밝아지므로 false는 여러 번 보아도 없을 때만 나온다: 처음에는
       * null이었다가 같은 key의 다음 사건에서 정해진다. 섬 합숙에서는 모두 null이다. 읽지 않았으면 칸이 없다
       */
      friendshipButtons?: (boolean | null)[];
      /** 시나리오 무인도의 칸. 다른 시나리오이거나 그 자리가 가려졌으면 칸이 없다 */
      island?: TrainingIsland;
      /** [섬 특훈] 단추. 다른 시나리오이거나, 섬 합숙이라 단추가 없거나, 가려졌거나 또렷하지 않으면 칸이 없다 */
      islandSpecial?: IslandSpecial;
    }
  | {
      /**
       * 훈련 메뉴에서 [섬 특훈]을 골랐을 때의 상승량(시나리오 무인도). 다섯 훈련과 견주는 `training-menu`와 섞이지 않게 따로
       * 둔다. 다시 고르면 값이 같아도 새로 내고, 못 읽은 칸이 읽히면 같은 key로 다시 낸다. 실패율은 화면에 없다
       */
      type: 'training-special';
      at: number;
      /** 같은 메뉴의 `training-menu` key와 앞부분(`:` 앞)이 같다 */
      key: string;
      /** 스피드·스태미나·파워·근성·지능 순. 작은 추가분까지 더한 값. 규칙은 `training-menu`와 같다 */
      gains: (number | null)[];
      skillPt: number | null;
      /** 오르는 건설 Pt("+88"). 못 읽었으면 null, 시설 칸을 찾지 못했으면 칸이 없다 */
      buildPt?: number | null;
      /**
       * 시설 여섯 칸에 보이는, 우정 게이지가 달린 얼굴 모두. 스피드·스태미나·파워·근성·지능·별 칸 순이고 칸 안에서는 왼쪽부터.
       * '그 외 n명'은 넣지 않는다. 한 칸이라도 몇 명인지 모르면 칸이 없다
       */
      partners?: TrainingPartner[];
    }
  | {
      /**
       * 추천을 게임 화면 위에 두를 자리(T26). 자리가 바뀔 때만 내고, 화면을 나오면 그 프레임에서 `screen: null`을 낸다.
       * 자리는 모두 프레임 대비 0~1이다
       */
      type: 'training-spots';
      at: number;
      /** `event`면 같은 이벤트의 `training-event`와 같다. `menu`면 훈련 메뉴에 들어온 뒤로 같다. null이면 앞 화면의 것 */
      key: string;
      /** 자리를 아는 화면. 화면을 나왔거나 자리를 모르면 null: 테두리를 지운다 */
      screen: 'menu' | 'event' | null;
      /** 훈련 단추(TRAINING_STATS 순) 또는 선택지(`training-event`의 choices와 같은 순서). 가렸거나 모르면 null */
      spots: (TrainingSpot | null)[];
      /** 지금 화면에서 읽는 자리. 버블 옆 한 줄이 피한다. 육성 메인처럼 `screen`이 null이어도 읽는 것이 있으면 있다 */
      avoid: NormRect[];
      /**
       * 버블 옆 한 줄이 되도록 피할 자리(D393): 육성 메인의 단추 전체와 이름(이름은 두 번 세어진다). 읽는 자리가 아니라 `avoid`보다 나중이다. 다른 화면이거나
       * 단추 배치를 모르면 칸이 없다
       */
      soft?: NormRect[];
    }
  | {
      type: 'training-start';
      at: number;
      key: string;
      /** 육성마(카드) 후보, 대표가 첫 번째 */
      trainee: CandidateAlternative[];
      /** 서포트 6칸(화면 순서). 못 읽은 칸은 빈 배열 */
      supports: CandidateAlternative[][];
      /** 부모 2칸 */
      parents: CandidateAlternative[][];
      /** 시나리오 이름 원문(다수결). 못 읽었거나 그 자리를 모르는 프로필이면 없음. 시나리오 대조는 domain */
      scenario?: string;
    };
