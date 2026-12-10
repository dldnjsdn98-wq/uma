/**
 * Electron preload가 `window.umaDesktop`으로 노출하는 다리.
 * preload(apps/desktop/src/preload)와 렌더러 구현(electron.ts)이 같이 쓰는 계약이다.
 * Node·Electron 객체는 넘기지 않고 직렬화 가능한 값만 주고받는다.
 */
import type { AppFolderKind, AppFolders, UpdateChannel, UpdateStatus } from './types.ts';
import type { CaptureSourceInfo } from '@uma/schema/capture';

export interface BridgeFileFilter {
  name: string;
  extensions: string[];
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
    choose(kind: 'data' | 'backup'): Promise<AppFolders | null>;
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
  };
}

/** IPC 채널 이름(main·preload 공용) */
export const IPC = {
  saveFile: 'uma:file:save',
  openFile: 'uma:file:open',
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
} as const;

/** main이 preload에 앱 정보를 넘기는 명령줄 인자(sandbox preload는 app을 못 쓴다) */
export const BRIDGE_ARG = { version: '--uma-version=', packaged: '--uma-packaged=' } as const;

declare global {
  interface Window {
    umaDesktop?: DesktopBridge;
  }
}
