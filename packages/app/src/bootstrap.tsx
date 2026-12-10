import { render } from 'preact';
import { createLogger } from '@uma/core';
import type { FeatureModule } from '@uma/schema';
import type { Platform } from '@uma/platform';
import { createIdbBackend, createStorage, type StorageBackend } from '@uma/storage';
import { initRuntime, installRouter, startFeatures, startTodayClock } from '@uma/runtime';
import { Shell } from '@uma/feature-shell';
import { DEFAULT_THEME_ID, getTheme, installFonts, installTheme, toast } from '@uma/ui';
import '@uma/ui/styles.css';
import { registry } from './registry.ts';

const log = createLogger('app');

export interface BootstrapOptions {
  root: HTMLElement;
  platform: Platform;
  /** 테스트용: 저장 백엔드 바꾸기(기본 IndexedDB) */
  backend?: StorageBackend;
  /** 테스트용: 등록표 바꾸기 */
  modules?: readonly FeatureModule[];
}

/** 앱 시작: 저장소 → runtime → 라우터 → 기능 시작 → 화면. 데스크톱·웹 공용. */
export async function bootstrap(opts: BootstrapOptions): Promise<void> {
  // 첫 화면부터 토큰이 있게 기본 테마·글꼴을 먼저 넣는다(설정을 읽으면 셸이 바꾼다).
  installTheme(getTheme(DEFAULT_THEME_ID));
  installFonts();
  const backend = opts.backend ?? (await createIdbBackend());
  const storage = createStorage(backend);
  initRuntime({ storage, platform: opts.platform });
  installRouter();
  startTodayClock();

  const { failed } = await startFeatures(opts.modules ?? registry);
  render(<Shell />, opts.root);
  for (const f of failed) {
    log.error(`기능 "${f.id}" 시작 실패`, f.error);
    toast.error(`일부 기능을 시작하지 못했습니다: ${f.id}`);
  }
}
