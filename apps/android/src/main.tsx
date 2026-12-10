/**
 * 안드로이드 앱 진입점(Capacitor WebView). 데스크톱·웹과 같은 공용 렌더러(@uma/app)를 띄우고,
 * 플랫폼만 android 구현(Kotlin 플러그인 다리)으로 바꾼다.
 * 처음 실행이거나 필수 권한이 빠졌으면 권한 안내(SetupScreen)를 먼저 보여 준다.
 */
import { render } from 'preact';
import { bootstrap } from '@uma/app';
import {
  createAndroidPlatform,
  createWebPlatform,
  type AndroidBridge,
  type Platform,
} from '@uma/platform';
import { DEFAULT_THEME_ID, getTheme, installFonts, installTheme } from '@uma/ui';
import '@uma/ui/styles.css';
import { createNativeBridge, isNativeAndroid } from './native.ts';
import { SetupScreen, needsSetup } from './setup/SetupScreen.tsx';
import { isPanelOutbound } from './overlay/protocol.ts';

const root = document.getElementById('app')!;
/** 권한 안내 화면 주소(공용 라우터보다 먼저 가로챈다) */
const SETUP_HASH = '#/android-setup';
const SEEN_KEY = 'uma.android.setupSeen';

const seen = () => {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
};
const markSeen = () => {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // 저장이 막혀도 다음 실행 때 안내가 한 번 더 뜰 뿐이다
  }
};

function showSetup(bridge: AndroidBridge, platform: Platform): Promise<void> {
  installTheme(getTheme(DEFAULT_THEME_ID));
  installFonts();
  return new Promise((resolve) => {
    const done = () => {
      markSeen();
      render(null, root);
      if (location.hash === SETUP_HASH) history.replaceState(null, '', '#/');
      resolve();
    };
    render(<SetupScreen bridge={bridge} platform={platform} onDone={done} />, root);
  });
}

async function main() {
  if (!isNativeAndroid()) {
    // 브라우저로 번들만 연 경우(vite dev): 웹 구현으로 대신한다
    await bootstrap({ root, platform: createWebPlatform({ appVersion: __APP_VERSION__ }) });
    return;
  }
  const bridge = await createNativeBridge();
  const platform = createAndroidPlatform(bridge);

  // 패널의 [점검] → 권한 안내 화면으로
  bridge.overlay.onMessage((m) => {
    if (isPanelOutbound(m) && m.type === 'open-setup') location.hash = SETUP_HASH;
  });
  window.addEventListener('hashchange', () => {
    if (location.hash === SETUP_HASH) location.reload();
  });

  const perm = await bridge.device.permissions();
  if (location.hash === SETUP_HASH || !seen() || needsSetup(perm))
    await showSetup(bridge, platform);
  await bootstrap({ root, platform });
}

void main();
