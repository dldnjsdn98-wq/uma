/**
 * Electron preload가 `window.umaDesktop`으로 노출하는 다리.
 * preload(apps/desktop/src/preload)와 렌더러 구현(electron.ts)이 같이 쓰는 계약이다.
 * Node·Electron 객체는 넘기지 않고 직렬화 가능한 값만 주고받는다.
 */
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
  /** 백업 폴더(T17 설정) 바로 아래 `.zip`만. 폴더가 없으면 BACKUP_FOLDER_UNSET 오류 */
  backupFolderWrite(req: { name: string; data: ArrayBuffer }): Promise<void>;
  backupFolderList(): Promise<{ name: string; modifiedAt: number }[]>;
  backupFolderRemove(req: { name: string }): Promise<void>;
  notify(req: { title: string; body?: string }): Promise<boolean>;
  setTitle(title: string): void;
  setAlwaysOnTop(on: boolean): Promise<void>;
  minimize(): Promise<void>;
}

/** 백업 폴더가 설정되지 않았을 때 main이 던지는 오류 메시지 표시 */
export const BACKUP_FOLDER_UNSET = 'BACKUP_FOLDER_UNSET';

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
} as const;

declare global {
  interface Window {
    umaDesktop?: DesktopBridge;
  }
}
