import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { BRIDGE_ARG, IPC, type BridgeWatchedFile, type DesktopBridge } from '@uma/platform/bridge';
import type { OverlayState, UpdateStatus } from '@uma/platform';

/** main이 additionalArguments로 넘긴 값(sandbox preload는 app을 못 쓴다) */
const arg = (prefix: string) =>
  process.argv.find((a) => a.startsWith(prefix))?.slice(prefix.length) ?? '';

/** 렌더러에 노출하는 다리. 직렬화 가능한 값만 주고받는다. */
const bridge: DesktopBridge = {
  appVersion: arg(BRIDGE_ARG.version) || '0.0.0',
  os: process.platform,
  packaged: arg(BRIDGE_ARG.packaged) === '1',
  saveFile: (req) => ipcRenderer.invoke(IPC.saveFile, req),
  openFile: (req) => ipcRenderer.invoke(IPC.openFile, req),
  backupFolderWrite: (req) => ipcRenderer.invoke(IPC.backupFolderWrite, req),
  backupFolderList: () => ipcRenderer.invoke(IPC.backupFolderList),
  backupFolderRemove: (req) => ipcRenderer.invoke(IPC.backupFolderRemove, req),
  notify: (req) => ipcRenderer.invoke(IPC.notify, req),
  setTitle: (title) => ipcRenderer.send(IPC.setTitle, title),
  setAlwaysOnTop: (on) => ipcRenderer.invoke(IPC.setAlwaysOnTop, on),
  minimize: () => ipcRenderer.invoke(IPC.minimize),
  update: {
    status: () => ipcRenderer.invoke(IPC.updateStatus),
    onStatus: (cb) => {
      const listener = (_e: IpcRendererEvent, s: UpdateStatus) => cb(s);
      ipcRenderer.on(IPC.updateChanged, listener);
      return () => void ipcRenderer.removeListener(IPC.updateChanged, listener);
    },
    check: () => ipcRenderer.invoke(IPC.updateCheck),
    getChannel: () => ipcRenderer.invoke(IPC.updateGetChannel),
    setChannel: (c) => ipcRenderer.invoke(IPC.updateSetChannel, c),
    install: () => void ipcRenderer.invoke(IPC.updateInstall),
  },
  folders: {
    get: () => ipcRenderer.invoke(IPC.foldersGet),
    choose: (kind) => ipcRenderer.invoke(IPC.foldersChoose, kind),
    open: (kind) => ipcRenderer.invoke(IPC.foldersOpen, kind),
  },
  capture: {
    listSources: () => ipcRenderer.invoke(IPC.captureList),
    select: (id) => ipcRenderer.invoke(IPC.captureSelect, id),
    remembered: () => ipcRenderer.invoke(IPC.captureRemembered),
    forget: () => ipcRenderer.invoke(IPC.captureForget),
    setActive: (on) => ipcRenderer.invoke(IPC.captureActive, on),
  },
  folderWatch: {
    start: (onFiles) => {
      const listener = (_e: IpcRendererEvent, files: BridgeWatchedFile[]) => onFiles(files);
      ipcRenderer.on(IPC.folderWatchFiles, listener);
      void ipcRenderer.invoke(IPC.folderWatchStart);
      return () => {
        ipcRenderer.removeListener(IPC.folderWatchFiles, listener);
        void ipcRenderer.invoke(IPC.folderWatchStop);
      };
    },
  },
  overlay: {
    open: (page, clickThrough, opts) =>
      ipcRenderer.invoke(IPC.overlayOpen, page, clickThrough, opts),
    close: () => ipcRenderer.invoke(IPC.overlayClose),
    setClickThrough: (on) => ipcRenderer.invoke(IPC.overlayClickThrough, on),
    setCollapsed: (on) => ipcRenderer.invoke(IPC.overlayCollapse, on),
    drag: (on) => ipcRenderer.invoke(IPC.overlayDrag, on),
    showApp: (on) => ipcRenderer.invoke(IPC.overlayShowApp, on),
    state: () => ipcRenderer.invoke(IPC.overlayState),
    onState: (cb) => {
      const listener = (_e: IpcRendererEvent, s: OverlayState) => cb(s);
      ipcRenderer.on(IPC.overlayChanged, listener);
      return () => void ipcRenderer.removeListener(IPC.overlayChanged, listener);
    },
  },
  ai: {
    hasKey: (p) => ipcRenderer.invoke(IPC.aiHasKey, p),
    setKey: (p, key) => ipcRenderer.invoke(IPC.aiSetKey, p, key),
    clearKey: (p) => ipcRenderer.invoke(IPC.aiClearKey, p),
    models: (p) => ipcRenderer.invoke(IPC.aiModels, p),
    ask: (req) => ipcRenderer.invoke(IPC.aiAsk, req),
    cancel: () => ipcRenderer.invoke(IPC.aiCancel),
  },
};

contextBridge.exposeInMainWorld('umaDesktop', bridge);
