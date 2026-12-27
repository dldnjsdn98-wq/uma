import type { Capability } from '@uma/schema';
import { AI_PROVIDERS, type PlatformAi } from './ai.ts';
import type { BridgeWatchedFile, DesktopBridge } from './bridge.ts';
import { capabilitySet, type Platform, type PlatformCapture } from './types.ts';
import { DISPLAY_MEDIA_CONSTRAINTS, isCaptureCancel, streamFrameSource } from './stream-source.ts';
import { createOverlayPublisher, type ChannelFactory } from './overlay-channel.ts';
import { watchOverlayState } from './overlay-state.ts';
import type { PlatformOverlay } from './types.ts';

/** main이 읽어 보낸 바이트 → File */
const toFile = (f: BridgeWatchedFile) =>
  new File([f.data], f.name, { type: f.type, lastModified: f.lastModified });

/** 오버레이 창(T15): 창은 main이 띄우고, 내용은 같은 출처 BroadcastChannel로 보낸다 */
function electronOverlay(
  overlay: NonNullable<DesktopBridge['overlay']>,
  channel?: ChannelFactory,
): PlatformOverlay {
  let publisher: ReturnType<typeof createOverlayPublisher> | null = null;
  const { setCollapsed, drag, showApp } = overlay;
  return {
    open: (page, { clickThrough, ...opts } = {}) => overlay.open(page, !!clickThrough, opts),
    close: () => overlay.close(),
    setClickThrough: (on) => overlay.setClickThrough(on),
    ...(setCollapsed ? { setCollapsed: (on: boolean) => setCollapsed(on) } : {}),
    ...(drag ? { drag: (on: boolean) => drag(on) } : {}),
    ...(showApp ? { showApp: (on: boolean) => showApp(on) } : {}),
    onState: (cb) => watchOverlayState(overlay.onState, overlay.state, cb),
    publish(page, data) {
      publisher ??= createOverlayPublisher(channel);
      publisher.publish(page, data);
    },
    // 게임 위 테두리(TRN-12)는 안드로이드만
    setOutlines: async () => false,
    onOutlinesLost: () => () => {},
  };
}

/** AI에게 물어보기(T23): 요청과 키는 main이 맡고 여기서는 넘기기만 한다 */
const electronAi = (ai: NonNullable<DesktopBridge['ai']>): PlatformAi => ({
  providers: AI_PROVIDERS,
  hasKey: (p) => ai.hasKey(p),
  setKey: (p, key) => ai.setKey(p, key),
  clearKey: (p) => ai.clearKey(p),
  models: (p) => ai.models(p),
  ask: (req) => ai.ask(req),
  cancel: () => ai.cancel(),
});

/** 데스크톱 창 캡처: main이 창 목록과 허락을 맡고, 렌더러는 getDisplayMedia로 스트림을 받는다. */
function electronCapture(bridge: DesktopBridge): PlatformCapture {
  /** 읽고 있는 화면 수(육성 도우미와 가져오기가 함께 읽을 수 있다) */
  let reading = 0;
  const count = (n: number) => {
    reading += n;
    void bridge.capture.setActive?.(reading > 0).catch(() => undefined);
  };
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
        const source = streamFrameSource(stream, { kind: 'window', label: name ?? '게임 창' });
        count(1);
        source.onEnded?.(() => count(-1));
        return source;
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
 * autoUpdate는 설치본에서만 켠다(T17). screenCapture는 게임 창 캡처(T04). overlayWindow는 오버레이 창(T15).
 */
export function createElectronPlatform(
  bridge: DesktopBridge,
  opts: { overlayChannel?: ChannelFactory } = {},
): Platform {
  const caps: Capability[] = ['notifications', 'backupFolder', 'folderWatch'];
  if (bridge.capture) caps.push('screenCapture');
  if (bridge.overlay) caps.push('overlayWindow');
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
        return files.map(toFile);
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
    ...(bridge.overlay ? { overlay: electronOverlay(bridge.overlay, opts.overlayChannel) } : {}),
    ...(bridge.ai ? { ai: electronAi(bridge.ai) } : {}),
    folders: {
      get: () => bridge.folders.get(),
      choose: (kind) => bridge.folders.choose(kind),
      open: (kind) => bridge.folders.open(kind),
    },
    folderWatch: {
      start: (onFiles) => bridge.folderWatch.start((files) => onFiles(files.map(toFile))),
    },
  };
}
