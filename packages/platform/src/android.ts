import type { Capability } from '@uma/schema';
import { bytesToBase64 } from '@uma/core';
import { androidFrameSource } from '@uma/capture/android';
import { createNativeOcr, type OcrEngine } from '@uma/vision';
import { AI_PROVIDERS, type PlatformAi } from './ai.ts';
import type {
  AndroidAiBridge,
  AndroidBridge,
  AndroidCaptureStartOptions,
} from './android-bridge.ts';
import { cleanLine, cleanOutlines } from './outlines.ts';
import { watchOverlayState } from './overlay-state.ts';
import {
  capabilitySet,
  type OverlayPage,
  type Platform,
  type PlatformCapture,
  type PlatformOverlay,
} from './types.ts';
import { acceptAttr, pickFiles } from './web.ts';

/**
 * 안드로이드 '폰 준비'(권한·캡처 점검·버블 띄우기) 화면 주소(해시). 앱 진입점이 공용 라우터보다 먼저 가로챈다.
 * 설정 화면에서 `location.hash = ANDROID_SETUP_HASH`로 연다(T19).
 */
export const ANDROID_SETUP_HASH = '#/android-setup';

/** 폰 캡처 기본값: 짧은 변 720px(넓은 화면 1080), 초당 2장, 변화 없으면 건너뜀(2초마다 한 장은 보냄) */
export const ANDROID_CAPTURE_DEFAULTS: Required<AndroidCaptureStartOptions> = {
  maxWidth: 720,
  fps: 2,
  format: 'jpeg',
  quality: 90,
  diffThreshold: 1.5,
  keepAliveMs: 2000,
  areaCandidates: false,
};

/**
 * 안드로이드 화면 캡처(CAP-01 안드로이드). 시스템 허락 창이 화면을 고르게 하므로 picker는 'browser'처럼 동작하고
 * listSources는 빈 배열이다. Android 14+는 세션마다 허락이 필요해 기억하지 않는다.
 */
function androidCapture(
  bridge: AndroidBridge,
  defaults: AndroidCaptureStartOptions,
): PlatformCapture {
  return {
    picker: 'browser',
    listSources: async () => [],
    async start(_id, opts = {}) {
      const { started } = await bridge.capture.start({ ...ANDROID_CAPTURE_DEFAULTS, ...defaults });
      if (!started) return null;
      return androidFrameSource(
        {
          nextFrame: (req) => bridge.capture.nextFrame(req),
          passSimilar: (ms) => bridge.capture.passSimilar?.(ms),
          stop: () => bridge.capture.stop(),
          onEnded: (cb) => bridge.capture.onEnded(cb),
        },
        { label: opts.label ?? '폰 화면' },
      );
    },
    remembered: async () => null,
    forget: async () => {},
  };
}

/** ML Kit 한국어 인식 → OcrEngine(`has('nativeOcr')`). 캡처 파이프라인의 ocr에 넘긴다 */
export function createAndroidOcr(bridge: AndroidBridge): OcrEngine {
  return createNativeOcr({
    recognize: ({ bytes, rect }) =>
      bridge.ocr.recognize(
        rect ? { data: bytesToBase64(bytes), rect } : { data: bytesToBase64(bytes) },
      ),
  });
}

/**
 * 안드로이드 오버레이(capability 'overlayWindow', T19): 버블 + 접이식 패널(OverlayPlugin의 작은 WebView, overlay.html).
 * `open`은 버블을 띄우고 패널을 펼친다. `open` 상태 = 버블이 떠 있음.
 * 패널 WebView는 늦게 뜨거나 다시 만들어지므로 패널이 'ready'를 보내면 마지막 값을 다시 보낸다.
 * 패널 메시지 모양: 앱 → 패널 `{ type: 'data', page, data }`, 패널 → 앱 `{ type: 'ready' }`(apps/android/src/overlay/protocol.ts).
 */
function androidOverlay(bridge: AndroidBridge): PlatformOverlay {
  const latest = new Map<OverlayPage, unknown>();
  const bubbleState = (s: { shown: boolean; clickThrough: boolean }) => ({
    open: s.shown,
    clickThrough: s.clickThrough,
  });
  const send = (page: OverlayPage, data: unknown) =>
    void bridge.overlay.post({ type: 'data', page, data }).catch(() => undefined);
  bridge.overlay.onMessage((m) => {
    if ((m as { type?: unknown } | null)?.type !== 'ready') return;
    for (const [page, data] of latest) send(page, data);
  });
  return {
    async open(_page, opts = {}) {
      if (!(await bridge.overlay.show())) return false;
      await bridge.overlay.setClickThrough(opts.clickThrough ?? false);
      await bridge.overlay.setExpanded(true);
      return true;
    },
    close: () => bridge.overlay.hide(),
    setClickThrough: (on) => bridge.overlay.setClickThrough(on),
    // 구독하자마자 지금 상태를 한 번 알린다(데스크톱과 같게): 폰 준비 화면에서 먼저 띄운 버블도 육성 도우미가 안다.
    onState: (cb) =>
      watchOverlayState(
        (changed) => bridge.overlay.onState((s) => changed(bubbleState(s))),
        async () => {
          const s = await bridge.overlay.state();
          return s ? bubbleState(s) : null;
        },
        cb,
      ),
    publish(page, data) {
      latest.set(page, data);
      send(page, data);
    },
    onOutlinesLost: (cb) => bridge.overlay.onOutlinesLost?.(cb) ?? (() => {}),
    async setOutlines(outlines) {
      try {
        return (await bridge.overlay.setOutlines?.(cleanOutlines(outlines))) ?? false;
      } catch {
        return false;
      }
    },
    async setBubbleLine(line) {
      try {
        return (await bridge.overlay.setBubbleLine?.(cleanLine(line))) ?? false;
      } catch {
        return false;
      }
    },
  };
}

/** 조각 저장 크기(원본 바이트). 이보다 작은 파일은 한 번에 */
export const SAVE_CHUNK = 512 * 1024;

/** 저장 위치 고르기 → 조각을 순서대로 → 끝. 중간에 실패하면 반쯤 쓴 파일을 지우고(ok=false) 오류를 다시 던진다 */
async function saveInChunks(
  d: Required<Pick<AndroidBridge['device'], 'beginSave' | 'writeChunk' | 'endSave'>>,
  name: string,
  mime: string,
  data: Blob,
): Promise<{ saved: boolean }> {
  const { token } = await d.beginSave({ name, mime });
  if (!token) return { saved: false };
  try {
    for (let at = 0; at < data.size; at += SAVE_CHUNK) {
      const part = new Uint8Array(await data.slice(at, at + SAVE_CHUNK).arrayBuffer());
      await d.writeChunk({ token, data: bytesToBase64(part) });
    }
  } catch (e) {
    await d.endSave({ token, ok: false }).catch(() => undefined);
    throw e;
  }
  return d.endSave({ token, ok: true });
}

export interface AndroidPlatformOptions {
  /** 캡처 기본값 덮어쓰기(측정·보정용) */
  capture?: AndroidCaptureStartOptions;
}

/** AI에게 물어보기(T23): 요청과 키는 네이티브가 맡고, 여기서는 답이 JSON인지만 확인한다 */
const androidAi = (ai: AndroidAiBridge): PlatformAi => ({
  providers: AI_PROVIDERS,
  hasKey: (p) => ai.hasKey(p),
  setKey: (p, key) => ai.setKey(p, key),
  clearKey: (p) => ai.clearKey(p),
  models: (p) => ai.models(p),
  async ask(req) {
    const r = await ai.ask(req);
    if (!r.ok) return r;
    try {
      return { ok: true, json: JSON.parse(r.text) as unknown, usage: r.usage };
    } catch {
      return { ok: false, error: 'bad-output', usage: r.usage };
    }
  },
  cancel: () => ai.cancel(),
});

/**
 * 안드로이드(Capacitor) 구현. 네이티브 일은 `AndroidBridge`(apps/android의 Kotlin 플러그인)가 한다.
 * - 파일 열기는 WebView의 파일 선택(input)을 그대로 쓰고, 저장은 시스템 문서 창(SAF)으로 한다.
 * - 오버레이(`Platform.overlay`)는 버블 + 접이식 패널. 권한 안내는 apps/android가 bridge로 직접 다룬다.
 */
export function createAndroidPlatform(
  bridge: AndroidBridge,
  opts: AndroidPlatformOptions = {},
): Platform {
  const caps: Capability[] = ['notifications', 'screenCapture', 'overlayWindow', 'nativeOcr'];
  return {
    kind: 'android',
    ...capabilitySet(caps),
    info: { appVersion: bridge.appVersion, os: bridge.os },
    files: {
      async save({ suggestedName, data }) {
        const mime = data.type || 'application/octet-stream';
        const d = bridge.device;
        // 큰 파일은 조각으로(메모리): 한 번에 한 조각만 읽어 base64로 넘긴다
        if (data.size > SAVE_CHUNK && d.beginSave && d.writeChunk && d.endSave)
          return saveInChunks(d as Required<typeof d>, suggestedName, mime, data);
        const bytes = new Uint8Array(await data.arrayBuffer());
        const r = await d.saveFile({ name: suggestedName, mime, data: bytesToBase64(bytes) });
        return { saved: r.saved };
      },
      open: (req = {}) => pickFiles({ accept: acceptAttr(req.filters), multiple: req.multiple }),
    },
    notify: (req) => bridge.device.notify(req),
    capture: androidCapture(bridge, opts.capture ?? {}),
    overlay: androidOverlay(bridge),
    ...(bridge.ai ? { ai: androidAi(bridge.ai) } : {}),
    window: {
      setTitle: (t) => {
        document.title = t;
      },
      setAlwaysOnTop: async () => {},
      minimize: async () => {},
    },
  };
}
