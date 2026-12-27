/**
 * Electron preload가 `window.umaDesktop`으로 노출하는 다리.
 * preload(apps/desktop/src/preload)와 렌더러 구현(electron.ts)이 같이 쓰는 계약이다.
 * Node·Electron 객체는 넘기지 않고 직렬화 가능한 값만 주고받는다.
 */
import type {
  AppFolderKind,
  AppFolders,
  OverlayPage,
  OverlayState,
  UpdateChannel,
  UpdateStatus,
} from './types.ts';
import type { PlatformAi } from './ai.ts';
import type { CaptureSourceInfo } from '@uma/schema/capture';

export interface BridgeFileFilter {
  name: string;
  extensions: string[];
}

/** main이 보내는 새 스크린샷 한 장(경로 없음) */
export interface BridgeWatchedFile {
  name: string;
  type: string;
  data: ArrayBuffer;
  lastModified: number;
}

export interface DesktopBridge {
  readonly appVersion: string;
  readonly os: string;
  saveFile(req: {
    suggestedName: string;
    data: ArrayBuffer;
    filters?: BridgeFileFilter[];
  }): Promise<{ canceled: boolean; path?: string }>;
  openFile(req: {
    filters?: BridgeFileFilter[];
    multiple?: boolean;
  }): Promise<{ name: string; type: string; data: ArrayBuffer; lastModified: number }[]>;
  /** 백업 폴더(T17 설정) 바로 아래 `.zip`만. 폴더가 없으면 BACKUP_FOLDER_UNSET 오류 */
  backupFolderWrite(req: { name: string; data: ArrayBuffer }): Promise<void>;
  backupFolderList(): Promise<{ name: string; modifiedAt: number }[]>;
  backupFolderRemove(req: { name: string }): Promise<void>;
  notify(req: { title: string; body?: string }): Promise<boolean>;
  setTitle(title: string): void;
  setAlwaysOnTop(on: boolean): Promise<void>;
  minimize(): Promise<void>;
  /** 설치본이면 true(자동 업데이트 가능) */
  readonly packaged: boolean;
  update: {
    status(): Promise<UpdateStatus>;
    /** main이 보내는 상태 변경. 돌려준 함수로 구독을 끊는다. */
    onStatus(cb: (s: UpdateStatus) => void): () => void;
    check(): Promise<void>;
    getChannel(): Promise<UpdateChannel>;
    setChannel(channel: UpdateChannel): Promise<void>;
    install(): void;
  };
  folders: {
    get(): Promise<AppFolders>;
    choose(kind: 'data' | 'backup' | 'screenshots'): Promise<AppFolders | null>;
    open(kind: AppFolderKind): Promise<void>;
  };
  /**
   * 게임 창 캡처(T04). select로 창을 정한 뒤 렌더러가 getDisplayMedia를 부르면 main이 그 창을 허락한다
   * (session.setDisplayMediaRequestHandler). 고른 창 이름은 desktop-config.json에 기억한다.
   */
  capture: {
    listSources(): Promise<CaptureSourceInfo[]>;
    /** 이 창을 다음 getDisplayMedia 요청에 허락하고 이름을 기억한다. 목록에 없는 id면 false */
    select(id: string): Promise<boolean>;
    remembered(): Promise<string | null>;
    forget(): Promise<void>;
    /** 화면을 읽는 중인지 알린다. 그동안 main이 앱 창을 최소화해도 느려지지 않게 한다 */
    setActive?(on: boolean): Promise<void>;
  };
  /** 스크린샷 폴더 감시(T10b). 돌려준 함수로 멈춘다 */
  folderWatch: {
    start(onFiles: (files: BridgeWatchedFile[]) => void): () => void;
  };
  /**
   * 오버레이 창(T15). main이 테두리 없는 항상 위 창을 하나만 띄운다(위치·크기는 desktop-config.json에 기억).
   * 없으면(이전 preload) 오버레이 능력을 켜지 않는다.
   */
  overlay?: {
    open(
      page: OverlayPage,
      clickThrough: boolean,
      opts?: { collapsed?: boolean; inactive?: boolean },
    ): Promise<boolean>;
    close(): Promise<void>;
    setClickThrough(on: boolean): Promise<void>;
    setCollapsed?(on: boolean): Promise<void>;
    drag?(on: boolean): Promise<boolean>;
    showApp?(on: boolean): Promise<void>;
    state(): Promise<OverlayState>;
    /** main이 보내는 상태 변경 */
    onState(cb: (s: OverlayState) => void): () => void;
  };
  /** AI에게 물어보기(T23). 요청과 키는 main이 맡는다. 없으면(이전 preload) 기능을 켜지 않는다 */
  ai?: Omit<PlatformAi, 'providers'>;
}

export { AI_PROVIDERS } from './ai.ts';
export { BACKUP_FOLDER_UNSET } from './backup-folder-error.ts';

/** IPC 채널 이름(main·preload 공용) */
export const IPC = {
  saveFile: 'uma:file:save',
  openFile: 'uma:file:open',
  backupFolderWrite: 'uma:backup-folder:write',
  backupFolderList: 'uma:backup-folder:list',
  backupFolderRemove: 'uma:backup-folder:remove',
  notify: 'uma:notify',
  setTitle: 'uma:window:title',
  setAlwaysOnTop: 'uma:window:always-on-top',
  minimize: 'uma:window:minimize',
  updateStatus: 'uma:update:status',
  /** main → 렌더러 상태 알림 */
  updateChanged: 'uma:update:changed',
  updateCheck: 'uma:update:check',
  updateGetChannel: 'uma:update:get-channel',
  updateSetChannel: 'uma:update:set-channel',
  updateInstall: 'uma:update:install',
  foldersGet: 'uma:folders:get',
  foldersChoose: 'uma:folders:choose',
  foldersOpen: 'uma:folders:open',
  captureList: 'uma:capture:list',
  captureSelect: 'uma:capture:select',
  captureRemembered: 'uma:capture:remembered',
  captureForget: 'uma:capture:forget',
  captureActive: 'uma:capture:active',
  folderWatchStart: 'uma:folder-watch:start',
  folderWatchStop: 'uma:folder-watch:stop',
  /** main → 렌더러 새 파일 알림 */
  folderWatchFiles: 'uma:folder-watch:files',
  overlayOpen: 'uma:overlay:open',
  overlayClose: 'uma:overlay:close',
  overlayClickThrough: 'uma:overlay:click-through',
  overlayCollapse: 'uma:overlay:collapse',
  overlayDrag: 'uma:overlay:drag',
  overlayShowApp: 'uma:overlay:show-app',
  overlayState: 'uma:overlay:state',
  /** main → 렌더러 오버레이 상태 알림 */
  overlayChanged: 'uma:overlay:changed',
  aiHasKey: 'uma:ai:has-key',
  aiSetKey: 'uma:ai:set-key',
  aiClearKey: 'uma:ai:clear-key',
  aiModels: 'uma:ai:models',
  aiAsk: 'uma:ai:ask',
  aiCancel: 'uma:ai:cancel',
} as const;

/** main이 preload에 앱 정보를 넘기는 명령줄 인자(sandbox preload는 app을 못 쓴다) */
export const BRIDGE_ARG = { version: '--uma-version=', packaged: '--uma-packaged=' } as const;

declare global {
  interface Window {
    umaDesktop?: DesktopBridge;
  }
}
