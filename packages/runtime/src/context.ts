import type { Platform } from '@uma/platform';
import type { Storage } from '@uma/storage';

/**
 * 앱 실행 환경(저장소·플랫폼). 앱 시작 때 `initRuntime`으로 한 번 정하고,
 * 기능 코드는 `getStorage()`/`usePlatform()`으로 꺼낸다.
 */
interface RuntimeContext {
  storage: Storage;
  platform: Platform;
}

let ctx: RuntimeContext | null = null;
const readyCallbacks: ((c: RuntimeContext) => void)[] = [];

export function initRuntime(next: RuntimeContext): void {
  ctx = next;
  for (const cb of readyCallbacks.splice(0)) cb(next);
}

/** 테스트용: 실행 환경을 비운다. */
export function resetRuntime(): void {
  ctx = null;
}

export function isRuntimeReady(): boolean {
  return ctx !== null;
}

/** 실행 환경이 준비되면 부른다(이미 준비됐으면 바로). */
export function onRuntimeReady(cb: (c: RuntimeContext) => void): void {
  if (ctx) cb(ctx);
  else readyCallbacks.push(cb);
}

export function getStorage(): Storage {
  if (!ctx) throw new Error('runtime이 아직 초기화되지 않았습니다(initRuntime)');
  return ctx.storage;
}

export function getPlatform(): Platform {
  if (!ctx) throw new Error('runtime이 아직 초기화되지 않았습니다(initRuntime)');
  return ctx.platform;
}

/** 컴포넌트에서 플랫폼을 쓴다(파일 저장, 알림 등). */
export const usePlatform = getPlatform;

/**
 * 정적 자산 기준 경로(앱 기준 상대 경로). T01 산출물을 앱이 이 경로로 내보낸다(tools/vite-static).
 *   assetUrl('supports', id, 72, ASSET_BASE)  // @uma/assets
 *   createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) })  // @uma/data
 */
export const ASSET_BASE = 'assets';
export const DATA_BASE = 'data';
