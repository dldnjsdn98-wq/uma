/**
 * 안드로이드 네이티브 다리(T19). apps/android가 Capacitor 플러그인(Kotlin)으로 이 모양을 만들어
 * `createAndroidPlatform(bridge)`에 넘긴다. packages는 Capacitor를 모른다.
 * 이미지·파일은 base64 문자열로 주고받는다(Capacitor 다리는 JSON만 넘긴다).
 *
 * 화면은 읽기만 한다: 접근성 서비스·입력 주입·메모리 접근 없음. 프레임은 저장·전송하지 않는다.
 */
import type { AndroidEncodedFrame, AndroidEndReason } from '@uma/capture/android';
import type { AiAnswer, AiUsage, PlatformAi } from './ai.ts';
import type { BubbleLine, OverlayOutline } from './outlines.ts';

export interface AndroidCaptureStartOptions {
  /**
   * 짧은 변 목표(px, 기본 720): 짧은 변이 이 값이 되게 줄인다(늘리지 않음). 넓은 화면(짧은 변/긴 변 > 0.7,
   * 폴드 펼침)은 글자 판독을 위해 짧은 변 1080까지 둔다. 긴 변은 1920까지
   */
  maxWidth?: number;
  /** 초당 최대 프레임(1~3, 기본 2) */
  fps?: number;
  /** 인코딩(기본 jpeg). OCR 정확도가 모자라면 png */
  format?: 'jpeg' | 'png';
  /** jpeg 품질(1~100, 기본 90) */
  quality?: number;
  /** 16×16 회색조 서명 평균 차이가 이보다 작으면 건너뜀(기본 1.5, T04 샘플러와 같은 기준) */
  diffThreshold?: number;
  /** 변화가 없어도 이 간격마다 한 장은 보낸다(ms, 기본 2000 — 다수결 표) */
  keepAliveMs?: number;
  /** 넓은 화면 가운데 9:16 기둥을 영역 후보(frame.candidates)로 보낼지(기본 false) */
  areaCandidates?: boolean;
}

/** ScreenCapturePlugin: MediaProjection + 포그라운드 서비스(type mediaProjection) */
export interface AndroidCaptureBridge {
  /**
   * 시스템 허락 창을 띄우고 캡처 서비스를 시작한다(Android 14+는 세션마다 허락).
   * 사용자가 거절하면 started=false.
   */
  start(opts?: AndroidCaptureStartOptions): Promise<{ started: boolean }>;
  nextFrame(req: { afterSeq: number; timeoutMs: number }): Promise<AndroidEncodedFrame | null>;
  /** 비슷한 프레임 거르기를 ms 동안 멈춘다(최대 3초, 초당 장수 제한은 그대로). 이전 앱에는 없다 */
  passSimilar?(ms: number): Promise<void>;
  stop(): Promise<void>;
  isRunning(): Promise<boolean>;
  /**
   * 점검용 통계: 이번 세션에서 본 프레임 수, 그중 거의 검은 프레임 수(게임이 FLAG_SECURE로 막으면 검게 온다),
   * 마지막 프레임 크기. 앱이 백그라운드여도 네이티브가 센다.
   */
  stats(): Promise<{
    frames: number;
    black: number;
    width: number;
    height: number;
    /** 위쪽에 알림·상태 표시줄이 겹쳐 보내지 않은 프레임 수 */
    held?: number;
    /** 네이티브가 올린 수 · JS가 nextFrame으로 요청한 수 · 넘긴 수(앱이 뒤에 있을 때 처리가 멈추는지 진단) */
    published?: number;
    requests?: number;
    delivered?: number;
    /** 찾은 게임 영역(원본 프레임 좌표). 아직 못 찾았으면 없다 */
    area?: { x: number; y: number; width: number; height: number };
  }>;
  /** 네이티브가 세션을 끝냈을 때(알림의 중지 버튼, 시스템이 회수, 오류). 돌려준 함수로 구독을 끊는다 */
  onEnded(cb: (reason: AndroidEndReason) => void): () => void;
}

export interface AndroidOverlayState {
  /** "다른 앱 위에 표시" 권한 */
  permitted: boolean;
  /** 버블이 떠 있는지 */
  shown: boolean;
  /** 패널이 펼쳐졌는지 */
  expanded: boolean;
  /** 클릭 통과 중인지 */
  clickThrough: boolean;
}

/**
 * OverlayPlugin: 떠 있는 버블(배지) + 접이식 패널(작은 WebView, `overlay.html`).
 * 위치·크기·투명도는 네이티브가 기억하고, 화면 회전 시 화면 안으로 다시 맞춘다.
 */
export interface AndroidOverlayBridge {
  state(): Promise<AndroidOverlayState>;
  /** 설정 화면(다른 앱 위에 표시)을 열고, 돌아오면 허용 여부를 돌려준다 */
  requestPermission(): Promise<boolean>;
  /**
   * 버블을 띄운다. 권한이 없으면 false.
   * whileCapturing: 사용자가 누르지 않았는데 띄울 때. 화면 공유가 끝났거나 끝나는 중이면 띄우지 않고 false
   */
  show(opts?: { whileCapturing?: boolean }): Promise<boolean>;
  hide(): Promise<void>;
  /** 버블 배지 글자(예: "3"). null이면 지운다 */
  setBadge(text: string | null): Promise<void>;
  setExpanded(expanded: boolean): Promise<void>;
  /** 클릭 통과: 패널이 터치를 받지 않고 게임으로 보낸다(버블은 계속 누를 수 있다) */
  setClickThrough(on: boolean): Promise<void>;
  /** 상태가 바뀔 때(버블 표시·패널 펼침·클릭 통과). 돌려준 함수로 구독을 끊는다 */
  onState(cb: (s: AndroidOverlayState) => void): () => void;
  /** 패널 투명도(0.3~1) */
  setOpacity(opacity: number): Promise<void>;
  /** 버블·패널의 밝기(앱 설정의 색 모드). system이면 시스템을 따른다. 이전 앱에는 없다 */
  setColorMode?(mode: 'system' | 'light' | 'dark'): Promise<void>;
  /** 게임 화면 위 테두리(TRN-12). 전체를 바꾸고 빈 목록이면 지운다. 그리지 못하면 false. 이전 앱에는 없다 */
  setOutlines?(outlines: readonly OverlayOutline[]): Promise<boolean>;
  /** 스스로 지웠거나 그리지 못한 테두리를 다시 그릴 수 있게 됐을 때. 이전 앱에는 없다 */
  onOutlinesLost?(cb: () => void): () => void;
  /** 버블 옆 한 줄(T26). null이면 지운다. 버블이 없으면 false. 이전 앱에는 없다 */
  setBubbleLine?(line: BubbleLine | null): Promise<boolean>;
  /** 앱 → 패널 메시지(JSON 직렬화 가능한 값) */
  post(message: unknown): Promise<void>;
  /** 패널 → 앱 메시지 */
  onMessage(cb: (message: unknown) => void): () => void;
}

/** NativeOcrPlugin: ML Kit 한국어 텍스트 인식(기기 안, 모델은 APK에 포함) */
export interface AndroidOcrBridge {
  recognize(req: {
    /** 인코딩된 그림(BMP·PNG·JPEG) base64 */
    data: string;
    rect?: { x: number; y: number; width: number; height: number };
  }): Promise<{
    lines: {
      text: string;
      confidence?: number;
      bbox: { x0: number; y0: number; x1: number; y1: number };
    }[];
  }>;
}

export interface AndroidPermissionStatus {
  /** 알림(Android 13+ POST_NOTIFICATIONS). 포그라운드 서비스 상시 알림에 필요 */
  notifications: boolean;
  /** 다른 앱 위에 표시 */
  overlay: boolean;
  /** 배터리 최적화 예외(백그라운드에서 서비스가 끊기지 않게) */
  batteryUnrestricted: boolean;
  /** 제조사(삼성 등 안내 문구를 고를 때) */
  manufacturer: string;
  /** Android API 수준 */
  sdkInt: number;
}

/** DevicePlugin: 권한 상태·설정 화면 열기·파일 저장(SAF)·알림 */
export interface AndroidDeviceBridge {
  permissions(): Promise<AndroidPermissionStatus>;
  requestNotifications(): Promise<boolean>;
  /** 배터리 최적화 예외 요청 창(거절하면 설정 목록) */
  requestBatteryUnrestricted(): Promise<boolean>;
  openAppSettings(): Promise<void>;
  /** 저장 위치 고르기(시스템 문서 창)로 파일 저장. 취소하면 saved=false */
  saveFile(req: { name: string; mime: string; data: string }): Promise<{ saved: boolean }>;
  /**
   * 큰 파일 조각 저장(백업 ZIP): 저장 위치 고르기 → 조각(base64) 순서대로 → 끝. 취소면 token 없음.
   * 한 덩어리 saveFile은 문자열·브리지·디코드 버퍼가 겹쳐 큰 파일에서 메모리를 몇 배로 쓴다
   */
  beginSave?(req: { name: string; mime: string }): Promise<{ token?: string }>;
  writeChunk?(req: { token: string; data: string }): Promise<void>;
  /** ok=false면 반쯤 쓴 파일을 지운다 */
  endSave?(req: { token: string; ok: boolean }): Promise<{ saved: boolean }>;
  notify(req: { title: string; body?: string }): Promise<boolean>;
  /** 짧게 진동(ms, 20~1000). 진동기가 없으면 조용히 넘어간다 */
  vibrate(ms?: number): Promise<void>;
  /** 게임을 연다(T19b). 게임을 찾지 못하면 앱을 뒤로 보내 바로 앞에 쓰던 앱이나 홈이 보인다. 둘 다 못 했으면 false */
  leaveApp?(): Promise<boolean>;
  /** 빠른 설정 타일·바로 가기로 연결을 부탁했는지. 한 번 가져가면 사라진다 */
  takeQuickStart?(): Promise<boolean>;
  /** 앱이 떠 있는 동안 타일·바로 가기로 다시 앞에 왔을 때 */
  onQuickStart?(cb: () => void): () => void;
}

/**
 * AiPlugin(T23): 요청과 키는 네이티브가 맡는다. 답은 글 그대로 오고 JSON인지는 `createAndroidPlatform`이 확인한다
 * (안드로이드의 JSON 해석기는 JSON이 아닌 글도 받아들인다).
 */
export interface AndroidAiBridge extends Omit<PlatformAi, 'providers' | 'ask'> {
  ask(
    req: Parameters<PlatformAi['ask']>[0],
  ): Promise<{ ok: true; text: string; usage: AiUsage } | Extract<AiAnswer, { ok: false }>>;
}

export interface AndroidBridge {
  readonly appVersion: string;
  readonly os: string;
  capture: AndroidCaptureBridge;
  overlay: AndroidOverlayBridge;
  ocr: AndroidOcrBridge;
  device: AndroidDeviceBridge;
  /** 없으면 AI에게 물어보기를 켜지 않는다 */
  ai?: AndroidAiBridge;
}
export type { AndroidEncodedFrame, AndroidEndReason } from '@uma/capture/android';
