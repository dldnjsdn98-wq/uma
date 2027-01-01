/**
 * Capacitor 플러그인(Kotlin, android/app/src/main/java/kr/gongbang/uma/) → AndroidBridge.
 * 플러그인 이름은 Kotlin의 @CapacitorPlugin(name = ...)과 같아야 한다.
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type {
  AiAskRequest,
  AiKeyResult,
  AiModels,
  AiProvider,
  AndroidAiBridge,
  AndroidBridge,
  AndroidEncodedFrame,
  AndroidOverlayState,
  BubbleLine,
  OverlayOutline,
} from '@uma/platform';
import { captureEnd, type EndReason } from './capture-end.ts';
import { parseCssColor } from './css-color.ts';

interface ScreenCapturePlugin {
  start(opts: object): Promise<{ started: boolean }>;
  /** ended: 공유가 이미 끝났을 때만 */
  nextFrame(req: {
    afterSeq: number;
    timeoutMs: number;
  }): Promise<{ frame?: AndroidEncodedFrame; ended?: EndReason }>;
  passSimilar(req: { ms: number }): Promise<void>;
  stop(): Promise<void>;
  isRunning(): Promise<{ running: boolean }>;
  stats(): ReturnType<AndroidBridge['capture']['stats']>;
  addListener(ev: 'ended', cb: (e: { reason: EndReason }) => void): Promise<PluginListenerHandle>;
}

interface OverlayPlugin {
  state(): Promise<AndroidOverlayState>;
  setClickThrough(req: { on: boolean }): Promise<void>;
  requestPermission(): Promise<{ permitted: boolean }>;
  show(req: { whileCapturing?: boolean }): Promise<{ shown: boolean }>;
  hide(): Promise<void>;
  setBadge(req: { text: string | null }): Promise<void>;
  setExpanded(req: { expanded: boolean }): Promise<void>;
  setOpacity(req: { opacity: number }): Promise<void>;
  setColorMode(req: { mode: 'system' | 'light' | 'dark' }): Promise<void>;
  setOutlines(req: { outlines: readonly OverlayOutline[] }): Promise<{ drawn: boolean }>;
  setBubbleLine(req: { line: BubbleLine | null }): Promise<{ shown: boolean }>;
  post(req: { message: string }): Promise<void>;
  addListener(ev: 'message', cb: (e: { message: string }) => void): Promise<PluginListenerHandle>;
  addListener(ev: 'state', cb: (e: AndroidOverlayState) => void): Promise<PluginListenerHandle>;
  addListener(ev: 'outlinesLost', cb: () => void): Promise<PluginListenerHandle>;
}

interface NativeOcrPlugin {
  recognize(req: object): Promise<Awaited<ReturnType<AndroidBridge['ocr']['recognize']>>>;
}

interface DevicePlugin {
  info(): Promise<{ appVersion: string; os: string }>;
  permissions(): ReturnType<AndroidBridge['device']['permissions']>;
  requestNotifications(): Promise<{ granted: boolean }>;
  requestBatteryUnrestricted(): Promise<{ granted: boolean }>;
  openAppSettings(): Promise<void>;
  saveFile(req: { name: string; mime: string; data: string }): Promise<{ saved: boolean }>;
  beginSave(req: { name: string; mime: string }): Promise<{ token?: string }>;
  writeChunk(req: { token: string; data: string }): Promise<void>;
  endSave(req: { token: string; ok: boolean }): Promise<{ saved: boolean }>;
  notify(req: { title: string; body?: string }): Promise<{ shown: boolean }>;
  setSystemBars(req: { color: string; dark: boolean }): Promise<void>;
  vibrate(req: { ms: number }): Promise<void>;
  leaveApp(): Promise<{ left: boolean }>;
  takeQuickStart(): Promise<{ connect: boolean }>;
  addListener(ev: 'quickStart', cb: () => void): Promise<PluginListenerHandle>;
}

/** 키를 돌려주는 메서드는 없다. 인자에 키와 물어본 내용이 들어 있으므로 여기서 로그를 남기지 않는다 */
interface AiPlugin {
  hasKey(req: { provider: AiProvider }): Promise<{ has: boolean }>;
  setKey(req: { provider: AiProvider; key: string }): Promise<AiKeyResult>;
  clearKey(req: { provider: AiProvider }): Promise<void>;
  models(req: { provider: AiProvider }): Promise<AiModels>;
  ask(req: AiAskRequest): ReturnType<AndroidAiBridge['ask']>;
  cancel(): Promise<void>;
}

const ScreenCapture = registerPlugin<ScreenCapturePlugin>('ScreenCapture');
const Overlay = registerPlugin<OverlayPlugin>('Overlay');
const NativeOcr = registerPlugin<NativeOcrPlugin>('NativeOcr');
const Device = registerPlugin<DevicePlugin>('UmaDevice');
const Ai = registerPlugin<AiPlugin>('UmaAi');

/** Capacitor 리스너(Promise 핸들)를 동기 해제 함수로 */
function listen<T>(
  add: (cb: (e: T) => void) => Promise<PluginListenerHandle>,
  cb: (e: T) => void,
): () => void {
  let handle: PluginListenerHandle | null = null;
  let off = false;
  void add(cb).then((h) => {
    if (off) void h.remove();
    else handle = h;
  });
  return () => {
    off = true;
    void handle?.remove();
  };
}

/** 네이티브 앱(안드로이드 WebView) 안에서 실행 중인지 */
export const isNativeAndroid = (): boolean =>
  Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

export async function createNativeBridge(): Promise<AndroidBridge> {
  const info = await Device.info();
  const end = captureEnd((cb) =>
    listen<{ reason: EndReason }>(
      (h) => ScreenCapture.addListener('ended', h),
      (e) => cb(e.reason),
    ),
  );
  return {
    appVersion: info.appVersion,
    os: info.os,
    capture: {
      start: (opts) => ScreenCapture.start(opts ?? {}),
      nextFrame: async (req) => {
        const { frame, ended } = await ScreenCapture.nextFrame(req);
        if (ended) end.fire(ended);
        return frame ?? null;
      },
      passSimilar: (ms) => ScreenCapture.passSimilar({ ms }),
      stop: () => ScreenCapture.stop(),
      isRunning: async () => (await ScreenCapture.isRunning()).running,
      stats: () => ScreenCapture.stats(),
      onEnded: end.on,
    },
    overlay: {
      state: () => Overlay.state(),
      requestPermission: async () => (await Overlay.requestPermission()).permitted,
      show: async (opts = {}) => (await Overlay.show(opts)).shown,
      hide: () => Overlay.hide(),
      setBadge: (text) => Overlay.setBadge({ text }),
      setExpanded: (expanded) => Overlay.setExpanded({ expanded }),
      setOpacity: (opacity) => Overlay.setOpacity({ opacity }),
      setColorMode: (mode) => Overlay.setColorMode({ mode }),
      setClickThrough: (on) => Overlay.setClickThrough({ on }),
      onState: (cb) => listen<AndroidOverlayState>((h) => Overlay.addListener('state', h), cb),
      setOutlines: async (outlines) => (await Overlay.setOutlines({ outlines })).drawn,
      setBubbleLine: async (line) => (await Overlay.setBubbleLine({ line })).shown,
      onOutlinesLost: (cb) => listen<void>((h) => Overlay.addListener('outlinesLost', h), cb),
      post: (message) => Overlay.post({ message: JSON.stringify(message) }),
      onMessage: (cb) =>
        listen<{ message: string }>(
          (h) => Overlay.addListener('message', h),
          (e) => {
            try {
              cb(JSON.parse(e.message));
            } catch {
              // 패널이 보낸 값이 JSON이 아니면 버린다
            }
          },
        ),
    },
    ocr: { recognize: (req) => NativeOcr.recognize(req) },
    ai: {
      hasKey: async (provider) => (await Ai.hasKey({ provider })).has,
      setKey: (provider, key) => Ai.setKey({ provider, key }),
      clearKey: (provider) => Ai.clearKey({ provider }),
      models: (provider) => Ai.models({ provider }),
      ask: (req) => Ai.ask(req),
      cancel: () => Ai.cancel(),
    },
    device: {
      permissions: () => Device.permissions(),
      requestNotifications: async () => (await Device.requestNotifications()).granted,
      requestBatteryUnrestricted: async () => (await Device.requestBatteryUnrestricted()).granted,
      openAppSettings: () => Device.openAppSettings(),
      saveFile: (req) => Device.saveFile(req),
      beginSave: (req) => Device.beginSave(req),
      writeChunk: (req) => Device.writeChunk(req),
      endSave: (req) => Device.endSave(req),
      notify: async (req) => (await Device.notify(req)).shown,
      vibrate: (ms = 200) => Device.vibrate({ ms }),
      leaveApp: async () => (await Device.leaveApp()).left,
      takeQuickStart: async () => (await Device.takeQuickStart()).connect,
      onQuickStart: (cb) => listen<void>((h) => Device.addListener('quickStart', h), cb),
    },
  };
}

/**
 * 시스템 막대(상단바·하단 내비게이션 바) 뒤 색을 지금 화면 배경(body)에 맞춘다.
 * 테마·밝기 전환을 따라가도록 html·body의 속성 변화와 시스템 다크 모드 변화를 지켜본다.
 */
export function syncSystemBars(): void {
  let last = '';
  const apply = () => {
    const c = parseCssColor(getComputedStyle(document.body).backgroundColor);
    if (!c) return;
    const dark = c.luminance < 0.5;
    const key = `${c.hex}:${dark}`;
    if (key === last) return;
    last = key;
    void Device.setSystemBars({ color: c.hex, dark }).catch(() => {
      last = ''; // 실패하면 다음 변화 때 다시 시도
    });
  };
  apply();
  const mo = new MutationObserver(() => requestAnimationFrame(apply));
  mo.observe(document.documentElement, { attributes: true, childList: true, subtree: false });
  mo.observe(document.head, { childList: true, subtree: true, characterData: true });
  mo.observe(document.body, { attributes: true });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', apply);
}
