import type { Platform } from './types.ts';
import { createWebPlatform } from './web.ts';
import { createElectronPlatform } from './electron.ts';

export * from './types.ts';
export * from './ai.ts';
export type { BubbleLine, OverlayOutline } from './outlines.ts';
export type { DesktopBridge } from './bridge.ts';
export { createWebPlatform, pickFiles, downloadBlob } from './web.ts';
export { createElectronPlatform } from './electron.ts';
export {
  subscribeOverlay,
  createOverlayPublisher,
  type ChannelFactory,
} from './overlay-channel.ts';
export type * from './android-bridge.ts';
export {
  createAndroidPlatform,
  createAndroidOcr,
  ANDROID_CAPTURE_DEFAULTS,
  ANDROID_SETUP_HASH,
  type AndroidPlatformOptions,
} from './android.ts';
export { streamFrameSource, DISPLAY_MEDIA_CONSTRAINTS, isCaptureCancel } from './stream-source.ts';

/** 실행 환경에 맞는 구현을 고른다. */
export function detectPlatform(opts: { appVersion?: string } = {}): Platform {
  if (typeof window !== 'undefined' && window.umaDesktop)
    return createElectronPlatform(window.umaDesktop);
  return createWebPlatform(opts);
}
