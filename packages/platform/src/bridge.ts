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
  notify(req: { title: string; body?: string }): Promise<boolean>;
  setTitle(title: string): void;
  setAlwaysOnTop(on: boolean): Promise<void>;
  minimize(): Promise<void>;
}

/** IPC 채널 이름(main·preload 공용) */
export const IPC = {
  saveFile: 'uma:file:save',
  openFile: 'uma:file:open',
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
