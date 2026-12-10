import type { Capability } from '@uma/schema';
import type { DesktopBridge } from './bridge.ts';
import { capabilitySet, type Platform } from './types.ts';

/**
 * 데스크톱(Electron) 렌더러 쪽 구현. 실제 일은 preload의 `window.umaDesktop` 다리를 거쳐 main이 한다.
 * autoUpdate는 설치본에서만 켠다(T17). screenCapture·overlayWindow 능력은 T04·T15가 구현하면서 여기에 더한다.
 */
export function createElectronPlatform(bridge: DesktopBridge): Platform {
  const caps: Capability[] = ['notifications', 'backupFolder', 'folderWatch'];
  if (bridge.packaged) caps.push('autoUpdate');
  return {
    kind: 'desktop',
    ...capabilitySet(caps),
    info: { appVersion: bridge.appVersion, os: bridge.os },
    files: {
      async save({ suggestedName, data, filters }) {
        const r = await bridge.saveFile({
          suggestedName,
          data: await data.arrayBuffer(),
          ...(filters ? { filters } : {}),
        });
        return r.canceled ? { saved: false } : { saved: true, ...(r.path ? { path: r.path } : {}) };
      },
      async open(req = {}) {
        const files = await bridge.openFile(req);
        return files.map(
          (f) => new File([f.data], f.name, { type: f.type, lastModified: f.lastModified }),
        );
      },
    },
    backupFolder: {
      async write(name, data) {
        await bridge.backupFolderWrite({ name, data: await data.arrayBuffer() });
      },
      list: () => bridge.backupFolderList(),
      remove: (name) => bridge.backupFolderRemove({ name }),
    },
    notify: (req) => bridge.notify(req),
    window: {
      setTitle: (t) => bridge.setTitle(t),
      setAlwaysOnTop: (on) => bridge.setAlwaysOnTop(on),
      minimize: () => bridge.minimize(),
    },
    ...(bridge.packaged
      ? {
          updater: {
            status: () => bridge.update.status(),
            onStatus: (cb) => bridge.update.onStatus(cb),
            check: () => bridge.update.check(),
            getChannel: () => bridge.update.getChannel(),
            setChannel: (c) => bridge.update.setChannel(c),
            installAndRestart: () => bridge.update.install(),
          },
        }
      : {}),
    folders: {
      get: () => bridge.folders.get(),
      choose: (kind) => bridge.folders.choose(kind),
      open: (kind) => bridge.folders.open(kind),
    },
    folderWatch: {
      start: (onFiles) =>
        bridge.folderWatch.start((files) =>
          onFiles(
            files.map(
              (f) => new File([f.data], f.name, { type: f.type, lastModified: f.lastModified }),
            ),
          ),
        ),
    },
  };
}
