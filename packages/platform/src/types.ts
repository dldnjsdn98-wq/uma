import type { Capability } from '@uma/schema';
import type { CaptureSourceInfo, FrameSource } from '@uma/schema/capture';
import type { PlatformAi } from './ai.ts';
import type { OverlayOutline } from './outlines.ts';
import { BACKUP_FOLDER_UNSET } from './backup-folder-error.ts';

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

export type UpdateChannel = 'stable' | 'beta';

/** 자동 업데이트 상태(데스크톱). `unsupported`: 개발 실행·설치본이 아닌 실행 등 */
export type UpdateStatus =
  | { state: 'idle' }
  | { state: 'unsupported' }
  | { state: 'checking' }
  | { state: 'latest'; checkedAt: number }
  | { state: 'downloading'; version: string; percent: number }
  | { state: 'ready'; version: string }
  | { state: 'error'; message: string };

/** 자동 업데이트(`has('autoUpdate')`일 때만 있다). 확인·내려받기는 main이 알아서 하고, 여기서는 상태를 보고 조작한다. */
export interface PlatformUpdater {
  status(): Promise<UpdateStatus>;
  /** 상태가 바뀔 때마다 부른다. 돌려준 함수로 구독을 끊는다. */
  onStatus(cb: (s: UpdateStatus) => void): () => void;
  check(): Promise<void>;
  getChannel(): Promise<UpdateChannel>;
  setChannel(channel: UpdateChannel): Promise<void>;
  /** 내려받은 업데이트를 설치하고 다시 시작(`ready`일 때만 의미가 있다) */
  installAndRestart(): void;
}

export type AppFolderKind = 'data' | 'backup' | 'logs' | 'screenshots';

export interface AppFolders {
  /** 앱 데이터(저장소·설정) 폴더 */
  data: string;
  /** 다시 시작하면 옮겨 갈 데이터 폴더 */
  pendingData?: string;
  /** 자동 백업 폴더. 정하지 않았으면 null(쓰기는 T02 folderAccess) */
  backup: string | null;
  /** 로그·충돌 기록 폴더 */
  logs: string;
  /** 게임 스크린샷 폴더(자동 가져오기, T10b). 정하지 않았으면 null */
  screenshots: string | null;
}

/** 앱 폴더 위치(데스크톱만). */
export interface PlatformFolders {
  get(): Promise<AppFolders>;
  /** 폴더 고르기 대화상자. 취소하면 null. 데이터 폴더는 다시 시작해야 적용된다. */
  choose(kind: 'data' | 'backup' | 'screenshots'): Promise<AppFolders | null>;
  /** 파일 탐색기로 연다 */
  open(kind: AppFolderKind): Promise<void>;
}

export interface CaptureStartOptions {
  /** 표시용 이름(없으면 창 이름) */
  label?: string;
}

/**
 * 게임 화면 캡처(`has('screenCapture')`일 때만 있다, T04·T19). 읽기 전용이다: 입력 자동화·메모리 접근 없음.
 * 프레임은 기기 안에서만 처리하고 저장·전송하지 않는다.
 */
export interface PlatformCapture {
  /**
   * 'app': 앱이 창 목록을 보여 준다(데스크톱, listSources 사용).
   * 'browser': 브라우저가 공유할 창을 고르게 한다(웹, listSources는 빈 배열).
   */
  readonly picker: 'app' | 'browser';
  /** 캡처할 수 있는 창·화면(데스크톱). 썸네일은 메모리에만 */
  listSources(): Promise<CaptureSourceInfo[]>;
  /**
   * 캡처 시작. 데스크톱은 sourceId(없으면 지난번에 고른 창, 없으면 null), 웹은 브라우저 선택 창.
   * 사용자가 취소하거나 창을 찾지 못하면 null. 고른 창은 다음 실행을 위해 기억한다(데스크톱).
   */
  start(sourceId?: string, opts?: CaptureStartOptions): Promise<FrameSource | null>;
  /** 기억한 창 이름(없으면 null) */
  remembered(): Promise<string | null>;
  forget(): Promise<void>;
}

/**
 * 스크린샷 폴더 감시(데스크톱만, capability `folderWatch`, T10b).
 * `folders.screenshots` 폴더 **바로 아래**(하위 폴더 제외)에 새로 생긴 `.png`·`.jpg`·`.jpeg`·`.webp`만,
 * 쓰기가 끝난 뒤(크기 안정 확인) 30MB 이하인 것을 알린다. 경로는 넘기지 않고 이름·바이트·수정 시각만 넘긴다.
 * 감시를 처음 시작한 때(또는 폴더를 바꾼 때) 이전 파일은 알리지 않고, 마지막으로 알린 시각 이후 것만 알린다.
 */
export interface PlatformFolderWatch {
  /** 감시를 시작한다. 돌려준 함수로 멈춘다(멈춘 동안 생긴 파일은 다음 시작 때 알리지 않는다). */
  start(onFiles: (files: File[]) => void): () => void;
}

/**
 * 오버레이 내용 이름. 'training' = 육성 도우미(T15, 데스크톱 오버레이 창·안드로이드 패널),
 * 'imports' = 실시간 인식 상태(T19, 안드로이드 패널의 가져오기 카드. 데스크톱 창은 열지 않는다)
 */
export type OverlayPage = 'training' | 'imports';

export interface OverlayOpenOptions {
  /** 클릭 통과(마우스가 아래 게임 창으로 간다). 기본 false */
  clickThrough?: boolean;
  /** 작은 아이콘으로 접은 채 연다. 이미 열려 있으면 그렇게 바꾼다(적지 않으면 그대로). 데스크톱만 */
  collapsed?: boolean;
  /** 게임의 포커스를 뺏지 않고 띄운다. 데스크톱만 */
  inactive?: boolean;
}

export interface OverlayState {
  open: boolean;
  /** 접혀 있는 동안에는 켜져 있어도 아이콘을 누를 수 있다 */
  clickThrough: boolean;
  /** 작은 아이콘으로 접혀 있음(데스크톱만) */
  collapsed?: boolean;
  /**
   * 접기·펴기 전역 단축키. 오버레이가 열려 있는 동안만 등록한다. 클릭 통과 중이면 통과를 끄고, 아니면 접고 편다.
   * 화면에 보일 이름('Ctrl+Shift+O'), 다른 앱이 먼저 쓰고 있어 등록하지 못했으면 null(데스크톱만)
   */
  shortcut?: string | null;
}

/**
 * 항상 위 작은 창(오버레이, capability `overlayWindow`, T15·T19). 게임 창 옆에 붙여 두는 표시 전용 창이다.
 * 내용은 앱 창이 `publish`로 보낸 직렬화 가능한 값만 그린다(오버레이는 저장소·캡처에 손대지 않는다).
 * 데스크톱: 테두리 없는 BrowserWindow(위치·크기 기억), 같은 출처 BroadcastChannel로 내용 전달.
 */
export interface PlatformOverlay {
  /** 열기(이미 열려 있으면 앞으로). 열었으면 true */
  open(page: OverlayPage, opts?: OverlayOpenOptions): Promise<boolean>;
  close(): Promise<void>;
  setClickThrough(on: boolean): Promise<void>;
  /** 작은 아이콘(56px)으로 접기·펴기. 가까운 화면 모서리를 기준으로 줄고 늘어난다. 데스크톱만 */
  setCollapsed?(on: boolean): Promise<void>;
  /**
   * 접은 아이콘 끌기. 누를 때 `true`, 뗄 때 `false`로 부르면 그사이 창이 마우스를 따라간다. 데스크톱만.
   * 뗄 때 창이 움직였으면 true를 준다. false면 누른 것이므로 펴면 된다.
   * (`-webkit-app-region: drag`로 만든 자리는 누르기를 받지 못해 이 함수로 끈다)
   */
  drag?(on: boolean): Promise<boolean>;
  /** 앱 창을 앞으로(false면 최소화). 오버레이 창에서도 부를 수 있다. 데스크톱만 */
  showApp?(on: boolean): Promise<void>;
  /** 열림·클릭 통과 상태가 바뀔 때(사용자가 오버레이를 직접 닫아도). 돌려준 함수로 끊는다 */
  onState(cb: (s: OverlayState) => void): () => void;
  /** 오버레이에 보여 줄 내용. 마지막 값을 기억했다가 오버레이가 새로 열리면 다시 보낸다 */
  publish(page: OverlayPage, data: unknown): void;
  /**
   * 게임 화면 위에 테두리를 그린다(TRN-12). 줄 때마다 전체를 바꾸고, 빈 목록이면 지운다.
   * 그리거나 지웠으면 true, 지원하지 않는 기기(데스크톱)·권한 없음·실패면 아무 일 없이 false.
   */
  setOutlines(outlines: readonly OverlayOutline[]): Promise<boolean>;
  /**
   * 기기가 스스로 지웠거나 그리지 못한 테두리를 **다시 그릴 수 있게 됐을 때** 한 번 부른다(회전, 공유한 앱이 가려졌다 돌아옴 등).
   * 옛 테두리를 되살리지 않으므로 받으면 그때의 목록을 setOutlines로 다시 보낸다. 앱이 `[]`로 지웠으면 부르지 않는다.
   * 돌려준 함수로 끊는다. 지원하지 않는 기기에서는 부르지 않는다.
   */
  onOutlinesLost(cb: () => void): () => void;
}

/**
 * 플랫폼 차이를 감추는 인터페이스. 기능 코드는 `@uma/runtime`의 `usePlatform()`으로 받는다.
 * 화면 캡처(capture)는 T04가 채웠다. 오버레이 창은 T15·T19가 이 인터페이스에 더한다(계약 변경).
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
  /** 자동 업데이트(데스크톱 설치본, T17) */
  readonly updater?: PlatformUpdater;
  /** 데이터·백업·로그 폴더(데스크톱, T17) */
  readonly folders?: PlatformFolders;
  /** 게임 화면 캡처(데스크톱 창 캡처·웹 화면 공유·안드로이드, T04·T19) */
  readonly capture?: PlatformCapture;
  /** 스크린샷 폴더 감시(데스크톱, T10b) */
  readonly folderWatch?: PlatformFolderWatch;
  /** 항상 위 오버레이 창(데스크톱 T15, 안드로이드 버블 T19). `has('overlayWindow')`일 때만 */
  readonly overlay?: PlatformOverlay;
  /** 사용자의 API 키로 AI에게 물어보기(데스크톱 T17, 안드로이드 T19). 웹판에는 없다 */
  readonly ai?: PlatformAi;
}

export function capabilitySet(caps: readonly Capability[]): Pick<Platform, 'capabilities' | 'has'> {
  const set = new Set(caps);
  return { capabilities: set, has: (c) => set.has(c) };
}
