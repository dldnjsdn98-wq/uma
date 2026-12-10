import { contextBridge, ipcRenderer } from 'electron';
import { IPC, type DesktopBridge } from '@uma/platform/bridge';

/** 렌더러에 노출하는 다리. 직렬화 가능한 값만 주고받는다. */
const bridge: DesktopBridge = {
  appVersion: process.env['npm_package_version'] ?? '0.0.0',
  os: process.platform,
  saveFile: (req) => ipcRenderer.invoke(IPC.saveFile, req),
  openFile: (req) => ipcRenderer.invoke(IPC.openFile, req),
  backupFolderWrite: (req) => ipcRenderer.invoke(IPC.backupFolderWrite, req),
  backupFolderList: () => ipcRenderer.invoke(IPC.backupFolderList),
  backupFolderRemove: (req) => ipcRenderer.invoke(IPC.backupFolderRemove, req),
  notify: (req) => ipcRenderer.invoke(IPC.notify, req),
  setTitle: (title) => ipcRenderer.send(IPC.setTitle, title),
  setAlwaysOnTop: (on) => ipcRenderer.invoke(IPC.setAlwaysOnTop, on),
  minimize: () => ipcRenderer.invoke(IPC.minimize),
};

contextBridge.exposeInMainWorld('umaDesktop', bridge);
