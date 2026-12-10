import type { Capability } from '@uma/schema';
import { BACKUP_FOLDER_UNSET } from './bridge.ts';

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

/**
 * 자동 백업 폴더(T02). 능력 'backupFolder'가 있을 때만 있다(데스크톱).
 * 폴더 위치는 T17의 폴더 설정(backup)이 정하고, 여기서는 그 폴더 바로 아래 `.zip` 이름만 다룬다.
 * 폴더가 설정되지 않았으면 오류 메시지에 BACKUP_FOLDER_UNSET이 들어간다(isBackupFolderUnset으로 확인).
 */
export interface PlatformBackupFolder {
  /** `.zip` 파일 쓰기(같은 이름이면 덮어씀). name은 경로 없는 파일 이름 */
  write(name: string, data: Blob): Promise<void>;
  /** 폴더 안 `.zip` 파일 목록 */
  list(): Promise<{ name: string; modifiedAt: number }[]>;
  remove(name: string): Promise<void>;
}

export { BACKUP_FOLDER_UNSET };

export function isBackupFolderUnset(e: unknown): boolean {
  return String((e as Error)?.message ?? e).includes(BACKUP_FOLDER_UNSET);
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
  /** 자동 백업 폴더 쓰기. 'backupFolder' 능력이 있을 때만 */
  readonly backupFolder?: PlatformBackupFolder;
  /** 시스템 알림. 권한이 없거나 거부되면 false */
  notify(req: NotifyRequest): Promise<boolean>;
  readonly window: PlatformWindow;
  readonly info: { appVersion: string; os: string };
}

export function capabilitySet(caps: readonly Capability[]): Pick<Platform, 'capabilities' | 'has'> {
  const set = new Set(caps);
  return { capabilities: set, has: (c) => set.has(c) };
}
