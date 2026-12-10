import type { Capability } from '@uma/schema';
import { bytesToBase64 } from '@uma/core';
import { androidFrameSource } from '@uma/capture/android';
import { createNativeOcr, type OcrEngine } from '@uma/vision';
import type { AndroidBridge, AndroidCaptureStartOptions } from './android-bridge.ts';
import { capabilitySet, type Platform, type PlatformCapture } from './types.ts';
import { acceptAttr, pickFiles } from './web.ts';

/** 폰 캡처 기본값: 세로 720px 폭, 초당 2장, 변화 없으면 건너뜀(2초마다 한 장은 보냄) */
export const ANDROID_CAPTURE_DEFAULTS: Required<AndroidCaptureStartOptions> = {
  maxWidth: 720,
  fps: 2,
  format: 'jpeg',
  quality: 90,
  diffThreshold: 1.5,
  keepAliveMs: 2000,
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

/** 오버레이 상태(임시 계약, 아래 PlatformOverlayDraft) */
export interface OverlayStateDraft {
  /** 버블이 떠 있는지 */
  open: boolean;
  /** 패널이 펼쳐졌는지 */
  expanded: boolean;
  clickThrough: boolean;
  /** 패널에 띄운 공용 페이지(라우트) */
  page: string | null;
}

/**
 * T15가 `Platform.overlay?`(capability 'overlayWindow')로 더할 계약의 **임시 사본**(총괄 예고, 2026-12-10).
 * 모양 `{ open(page, opts), close(), setClickThrough(on), onState(cb), publish(page, data) }`만 맞춰 두고,
 * T15 병합 뒤 main을 합칠 때 공용 정의로 바꾼다(늦게 들어가는 쪽이 맞춘다). 패널 쪽은 `subscribeOverlay(page, cb)`.
 */
export interface PlatformOverlayDraft {
  /** 버블을 띄우고 패널에 page를 연다. 권한이 없으면 false */
  open(page: string, opts?: { expanded?: boolean; opacity?: number }): Promise<boolean>;
  close(): Promise<void>;
  setClickThrough(on: boolean): Promise<void>;
  onState(cb: (s: OverlayStateDraft) => void): () => void;
  /** page를 보고 있는 패널에 데이터를 보낸다(마지막 값은 패널이 다시 열려도 다시 보낸다) */
  publish(page: string, data: unknown): Promise<void>;
}

/** 안드로이드 오버레이: 버블 + 접이식 패널(OverlayPlugin). 패널 메시지는 apps/android/src/overlay/protocol.ts */
function androidOverlay(bridge: AndroidBridge): PlatformOverlayDraft {
  let page: string | null = null;
  const latest = new Map<string, unknown>();
  const toState = (s: { shown: boolean; expanded: boolean; clickThrough: boolean }) => ({
    open: s.shown,
    expanded: s.expanded,
    clickThrough: s.clickThrough,
    page,
  });
  const resend = async () => {
    if (!page) return;
    await bridge.overlay.post({ type: 'route', route: page });
    if (latest.has(page)) await bridge.overlay.post({ type: 'data', page, data: latest.get(page) });
  };
  // 패널 WebView는 늦게 뜬다: 'ready'가 오면 지금 페이지와 마지막 데이터를 다시 보낸다
  bridge.overlay.onMessage((m) => {
    if ((m as { type?: unknown } | null)?.type === 'ready') void resend();
  });
  return {
    async open(next, opts = {}) {
      if (!(await bridge.overlay.show())) return false;
      page = next;
      if (opts.opacity != null) await bridge.overlay.setOpacity(opts.opacity);
      await bridge.overlay.setExpanded(opts.expanded ?? true);
      await resend();
      return true;
    },
    async close() {
      page = null;
      await bridge.overlay.hide();
    },
    setClickThrough: (on) => bridge.overlay.setClickThrough(on),
    onState: (cb) => bridge.overlay.onState((s) => cb(toState(s))),
    async publish(target, data) {
      latest.set(target, data);
      if (target === page) await bridge.overlay.post({ type: 'data', page: target, data });
    },
  };
}

/** 안드로이드 Platform + 임시 오버레이(T15 병합 뒤 Platform.overlay로 합친다) */
export type AndroidPlatform = Platform & { overlay: PlatformOverlayDraft };

export interface AndroidPlatformOptions {
  /** 캡처 기본값 덮어쓰기(측정·보정용) */
  capture?: AndroidCaptureStartOptions;
}

/**
 * 안드로이드(Capacitor) 구현. 네이티브 일은 `AndroidBridge`(apps/android의 Kotlin 플러그인)가 한다.
 * - 파일 열기는 WebView의 파일 선택(input)을 그대로 쓰고, 저장은 시스템 문서 창(SAF)으로 한다.
 * - 오버레이는 T15 예고 모양의 임시 `overlay`(PlatformOverlayDraft). 권한 안내는 apps/android가 bridge로 직접 다룬다.
 */
export function createAndroidPlatform(
  bridge: AndroidBridge,
  opts: AndroidPlatformOptions = {},
): AndroidPlatform {
  const caps: Capability[] = ['notifications', 'screenCapture', 'overlayWindow', 'nativeOcr'];
  return {
    kind: 'android',
    ...capabilitySet(caps),
    info: { appVersion: bridge.appVersion, os: bridge.os },
    files: {
      async save({ suggestedName, data }) {
        const bytes = new Uint8Array(await data.arrayBuffer());
        const r = await bridge.device.saveFile({
          name: suggestedName,
          mime: data.type || 'application/octet-stream',
          data: bytesToBase64(bytes),
        });
        return { saved: r.saved };
      },
      open: (req = {}) => pickFiles({ accept: acceptAttr(req.filters), multiple: req.multiple }),
    },
    notify: (req) => bridge.device.notify(req),
    capture: androidCapture(bridge, opts.capture ?? {}),
    overlay: androidOverlay(bridge),
    window: {
      setTitle: (t) => {
        document.title = t;
      },
      setAlwaysOnTop: async () => {},
      minimize: async () => {},
    },
  };
}
