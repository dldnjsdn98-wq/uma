import type { Capability } from '@uma/schema';
import type { DesktopBridge } from './bridge.ts';
import { capabilitySet, type Platform, type PlatformCapture } from './types.ts';
import { DISPLAY_MEDIA_CONSTRAINTS, isCaptureCancel, streamFrameSource } from './stream-source.ts';

/** 데스크톱 창 캡처: main이 창 목록과 허락을 맡고, 렌더러는 getDisplayMedia로 스트림을 받는다. */
function electronCapture(bridge: DesktopBridge): PlatformCapture {
  return {
    picker: 'app',
    listSources: () => bridge.capture.listSources(),
    async start(sourceId, opts = {}) {
      let id = sourceId;
      let name = opts.label;
      if (!id) {
        const remembered = (await bridge.capture.listSources()).find((s) => s.remembered);
        if (!remembered) return null;
        id = remembered.id;
        name ??= remembered.name;
      }
      if (!(await bridge.capture.select(id))) return null;
      if (!name) name = (await bridge.capture.listSources()).find((s) => s.id === id)?.name;
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia(DISPLAY_MEDIA_CONSTRAINTS);
        return streamFrameSource(stream, { kind: 'window', label: name ?? '게임 창' });
      } catch (e) {
        if (isCaptureCancel(e)) return null;
        throw e;
      }
    },
    remembered: () => bridge.capture.remembered(),
    forget: () => bridge.capture.forget(),
  };
}

/**
 * 데스크톱(Electron) 렌더러 쪽 구현. 실제 일은 preload의 `window.umaDesktop` 다리를 거쳐 main이 한다.
 * autoUpdate는 설치본에서만 켠다(T17). screenCapture는 게임 창 캡처(T04). overlayWindow는 T15가 더한다.
 */
export function createElectronPlatform(bridge: DesktopBridge): Platform {
  const caps: Capability[] = ['notifications', 'backupFolder', 'folderWatch'];
  if (bridge.capture) caps.push('screenCapture');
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
    ...(bridge.capture ? { capture: electronCapture(bridge) } : {}),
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
