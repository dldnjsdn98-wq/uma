/**
 * 화면 인식기 계약과 등록. 파이프라인이 프레임마다 화면 종류를 판별하고, 그 종류를 맡은 인식기에 넘긴다.
 * T15(육성 HUD·이벤트)·T13(스킬 구입) 등은 여기 인식기를 등록해 같은 파이프라인을 재사용한다.
 */
import type { Frame, RecognitionEvent, ScreenKind } from '@uma/schema/capture';
import type { FrameAnalyzer, FrameInfo, IngestOptions, OcrEngine } from '@uma/vision';

/**
 * 프레임 분석기(메인 스레드 쪽 손잡이). 브라우저에서는 비전 Worker 클라이언트(@uma/workers/vision의
 * frameAnalyzerClient)가, Node 측정 도구에서는 localAnalyzer(createFrameAnalyzer(...))가 구현한다.
 * ingest는 프레임 소유권을 가져간다(ImageBitmap은 Worker로 넘어가 닫힌다).
 */
export interface FrameAnalyzerPort extends Omit<FrameAnalyzer, 'ingest'> {
  ingest(frame: Frame, opts: IngestOptions): Promise<FrameInfo>;
}

/** 판별까지 끝난 프레임 */
export interface AnalyzedFrame {
  index: number;
  at: number;
  info: FrameInfo;
  /** 직전 처리 프레임과 화면 종류가 다르면 true */
  kindChanged: boolean;
}

/** SSR 서포트 카드 이름·칭호(서포트 상세 카드명 OCR 교차 확인, CAP-04) */
export interface SupportName {
  id: string;
  /** 캐릭터 이름(한국어) */
  name: string;
  /** 칭호(대괄호 포함 가능). 한국어 칭호가 없으면 null */
  title: string | null;
}

export interface RecognizerOptions {
  /** 인자 이름 사전(OCR 보정). 청·적 인자, 고유기·스킬 이름 등 */
  factorNames?: readonly string[];
  /**
   * SSR 서포트 카드 이름·칭호(서포트 상세 화면 카드명 OCR 교차 확인, CAP-04). 없으면 그림 대조 + 돌파만 쓴다.
   * 화면 프로필의 support-detail에 `regions.name`(캐릭터 이름 줄)이 있어야 읽는다(`regions.title`은 선택).
   */
  supportNames?: readonly SupportName[];
  /** 재획득 검토 목록을 비운 횟수(프레임마다 다시 묻는다). 바뀌면 그때까지 읽은 회차를 버리고 새 묶음으로 읽는다(FAC-11) */
  rerollClears?: () => number;
}

export interface RecognizerContext {
  analyzer: FrameAnalyzerPort;
  /** 없으면 글자를 읽지 않는다(이름 없이 별·색만) */
  ocr: OcrEngine | null;
  signal: AbortSignal;
  options: RecognizerOptions;
  /**
   * 진단 로그 한 줄(선택, 진단을 켰을 때만): 숫자와 id만 넣는다(그림·픽셀 금지). 파이프라인이 프레임당 줄 수를 제한한다.
   */
  debug?: (line: string) => void;
  /**
   * 사건을 바로 낸다(선택). `recognize`가 돌려주는 사건은 그 프레임의 OCR이 모두 끝난 뒤에야 나가므로, 늦으면 안 되는
   * 것(목록이 움직이기 시작함 등)만 이것으로 낸다. 없으면 돌려주는 사건에 넣는다
   */
  emit?: (e: RecognitionEvent) => void;
}

export interface ScreenRecognizer {
  /** 고유 이름(로그·중복 등록 방지) */
  readonly id: string;
  /** 맡는 화면 종류 */
  readonly kinds: readonly ScreenKind[];
  recognize(frame: AnalyzedFrame, ctx: RecognizerContext): Promise<RecognitionEvent[]>;
  /** 소스가 끝났을 때(요약 사건 등) */
  finish?(at: number): RecognitionEvent[];
}

/** 인식기는 상태가 있어 세션마다 새로 만든다 */
export type RecognizerFactory = () => ScreenRecognizer;

export interface RecognizerRegistry {
  /** 같은 id를 다시 등록하면 바꾼다. 돌려준 함수로 해제 */
  register(id: string, factory: RecognizerFactory): () => void;
  ids(): string[];
  /** 세션용 인식기 묶음을 새로 만든다 */
  instantiate(): ScreenRecognizer[];
}

export function createRecognizerRegistry(): RecognizerRegistry {
  const map = new Map<string, RecognizerFactory>();
  return {
    register(id, factory) {
      map.set(id, factory);
      return () => {
        if (map.get(id) === factory) map.delete(id);
      };
    },
    ids: () => [...map.keys()],
    instantiate: () => [...map.values()].map((f) => f()),
  };
}

/** 앱 공용 등록표 */
export const recognizers: RecognizerRegistry = createRecognizerRegistry();

/** 앱 공용 등록표에 인식기를 더한다(T15 등). */
export function registerRecognizer(id: string, factory: RecognizerFactory): () => void {
  return recognizers.register(id, factory);
}

/** Node·테스트용: vision의 분석기를 RGBA 프레임으로 감싼다 */
export function localAnalyzer(a: FrameAnalyzer): FrameAnalyzerPort {
  return {
    ...a,
    ingest(frame, opts) {
      const p = frame.pixels;
      if (!('data' in p)) throw new Error('localAnalyzer는 RGBA 프레임만 받는다');
      return a.ingest(p, opts);
    },
  };
}
