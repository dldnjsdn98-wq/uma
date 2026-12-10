import type { Capability } from '@uma/schema';

export type PlatformKind = 'web' | 'desktop' | 'android';

/** 파일 선택 필터. extensions는 점 없이: ['zip'] */
export interface FileFilter {
  name: string;
  extensions: string[];
}

export interface SaveFileRequest {
  suggestedName: string;
  data: Blob;
  filters?: FileFilter[];
}

export interface SaveFileResult {
  /** 사용자가 취소하면 false */
  saved: boolean;
  /** 데스크톱에서 저장한 경로(웹은 없음) */
  path?: string;
}

export interface OpenFileRequest {
  filters?: FileFilter[];
  multiple?: boolean;
}

export interface NotifyRequest {
  title: string;
  body?: string;
}

export interface PlatformFiles {
  save(req: SaveFileRequest): Promise<SaveFileResult>;
  /** 취소하면 빈 배열. 같은 파일을 연속으로 골라도 매번 돌려준다. */
  open(req?: OpenFileRequest): Promise<File[]>;
}

export interface PlatformWindow {
  setTitle(title: string): void;
  /** 항상 위(데스크톱만, 웹은 아무 일도 하지 않음) */
  setAlwaysOnTop(on: boolean): Promise<void>;
  minimize(): Promise<void>;
}

/**
 * 플랫폼 차이를 감추는 인터페이스. 기능 코드는 `@uma/runtime`의 `usePlatform()`으로 받는다.
 * 화면 캡처(FrameSource)는 T04, 오버레이 창은 T15·T19가 이 인터페이스에 더한다(계약 변경).
 */
export interface Platform {
  readonly kind: PlatformKind;
  readonly capabilities: ReadonlySet<Capability>;
  has(cap: Capability): boolean;
  readonly files: PlatformFiles;
  /** 시스템 알림. 권한이 없거나 거부되면 false */
  notify(req: NotifyRequest): Promise<boolean>;
  readonly window: PlatformWindow;
  readonly info: { appVersion: string; os: string };
}

export function capabilitySet(caps: readonly Capability[]): Pick<Platform, 'capabilities' | 'has'> {
  const set = new Set(caps);
  return { capabilities: set, has: (c) => set.has(c) };
}
