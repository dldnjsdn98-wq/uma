/**
 * 비전 Worker의 메서드 표(타입만). 진입점은 vision.worker.ts, 메인 쪽은 vision-client.ts.
 */
import type { LimitBreakSpec, NormRect, ScreenProfile } from '@uma/schema/capture';
import type {
  CandidateGroup,
  FactorCardHit,
  FrameInfo,
  LimitBreakRead,
  MatchParams,
  Rect,
  RgbaImage,
  StitchInput,
  StitchOptions,
  StitchResult,
} from '@uma/vision';
import type { TemplateKind } from './templates.ts';

export interface MatchOwnershipArgs {
  image: RgbaImage;
  kind: TemplateKind;
  /** @uma/assets 폴더의 절대 URL */
  assetBase: string;
  /**
   * 대조 파라미터 덮어쓰기(기본 = 현행). 넓은 화면 사진을 키워 보낼 때 maxWidth(줄이지 않을 폭)와
   * groupRadius(같은 위치로 묶는 거리, 키운 배율만큼)를 준다.
   */
  params?: Partial<MatchParams>;
  /**
   * 육성 우마무스메 목록의 「미해방」 구분 띠 아래를 빼고 대조한다(띠 폭은 이 게임 열 폭 기준).
   * 서포트에는 쓰지 않는다.
   */
  stopAtUnreleased?: { gameWidth: number };
  /** 서포트: 대표 카드의 돌파(마름모)도 읽는다(@uma/vision readPhotoLimitBreaks) */
  readLimitBreaks?: boolean;
}

export interface MatchOwnershipResult {
  /** 좌표는 입력 이미지 기준 */
  groups: CandidateGroup[];
  scale: number;
  keypoints: number;
  /** 이번 요청에서 템플릿을 네트워크로 받았는지(캐시·메모리면 false) */
  templatesDownloaded: boolean;
  /** 미해방 띠를 찾아 그 아래를 뺐으면 띠 윗변 y(입력 좌표), 아니면 null */
  cutAt?: number | null;
  /** readLimitBreaks일 때: groups와 같은 순서의 돌파(0~4, 모르면 null) */
  limitBreaks?: (0 | 1 | 2 | 3 | 4 | null)[];
}

/** 진행률: 엔진 준비 → 템플릿 → 대조(done/total) */
export type VisionProgress =
  { stage: 'engine' } | { stage: 'templates' } | { stage: 'match'; done: number; total: number };

/** 실시간 인식 프레임(T04): ImageBitmap(브라우저) 또는 RGBA. Worker로 소유권을 넘긴다 */
export interface FrameIngestArgs {
  pixels: ImageBitmap | RgbaImage;
  profiles: readonly ScreenProfile[];
  manualArea?: NormRect | null;
  /** 개발용 판정 진단(FrameInfo.candidates) */
  diagnostics?: boolean;
  /** 게임 영역 후보(정규화) */
  areaCandidates?: readonly NormRect[];
  /** 앱 자신의 오버레이(정규화) */
  occlusions?: readonly NormRect[];
  /** 프레임 흐름 이름(파이프라인마다) */
  stream?: string;
}

export type VisionApi = {
  matchOwnership(args: MatchOwnershipArgs): MatchOwnershipResult;
  stitch(args: { inputs: StitchInput[]; opts?: StitchOptions }): StitchResult;
  /** 엔진과 템플릿을 미리 읽어 둔다 */
  warmup(args: { assetBase: string; kinds: TemplateKind[] }): { ready: true };

  // ── 실시간 인식(T04): 프레임은 Worker 메모리에 최근 3장만, 저장·전송 없음 ──
  /** 프레임을 받아 판별·스크롤 추정. 이후 요청은 돌려준 id로 */
  frameIngest(args: FrameIngestArgs): FrameInfo;
  frameMatch(args: {
    id: number;
    rect: Rect;
    kind: TemplateKind;
    assetBase: string;
    params?: Partial<MatchParams>;
  }): CandidateGroup[];
  frameLimitBreaks(args: {
    id: number;
    arts: Rect[];
    spec: LimitBreakSpec;
    slack?: number;
  }): LimitBreakRead[];
  frameFactorCards(args: { id: number; rect: Rect; columns: number }): FactorCardHit[];
  frameFactorNames(args: {
    id: number;
    cards: Pick<FactorCardHit, 'name' | 'whiteText'>[];
  }): RgbaImage[];
  frameCrop(args: { id: number; rect: Rect; maxWidth?: number }): RgbaImage;
  frameRelease(args: { id: number }): { ok: true };
  /** 스크롤 기준·프레임을 모두 버린다(세션 시작·재개) */
  frameReset(args: { keepCalibration?: boolean; stream?: string }): { ok: true };
};
