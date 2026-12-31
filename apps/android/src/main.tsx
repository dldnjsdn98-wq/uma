/**
 * 안드로이드 앱 진입점(Capacitor WebView). 데스크톱·웹과 같은 공용 렌더러(@uma/app)를 띄우고,
 * 플랫폼만 android 구현(Kotlin 플러그인 다리)으로 바꾼다.
 * 처음 실행이거나 필수 권한이 빠졌으면 권한 안내(SetupScreen)를 먼저 보여 준다.
 */
import { render } from 'preact';
import { bootstrap } from '@uma/app';
import {
  ANDROID_SETUP_HASH,
  createAndroidOcr,
  createAndroidPlatform,
  createWebPlatform,
  type AndroidBridge,
} from '@uma/platform';
import { DEFAULT_THEME_ID, getTheme, installFonts, installTheme } from '@uma/ui';
import '@uma/ui/styles.css';
import { createNativeBridge, isNativeAndroid, syncSystemBars } from './native.ts';
import { endOrphanCapture } from './orphan-capture.ts';
import { leaveOnConnect, wireQuickStart } from './quick-start.ts';
import { needsSetup } from './setup/needs-setup.ts';
import { goBack } from './setup/back.ts';
import { SetupScreen } from './setup/SetupScreen.tsx';
import { setOcrProvider } from '@uma/workers/ocr';
import { syncColorMode, wireBubble } from './bubble.ts';
import { appSettings } from '@uma/feature-shell/selectors';

const root = document.getElementById('app')!;
/** 권한 안내 화면 주소(공용 라우터보다 먼저 가로챈다) */
const SETUP_HASH = ANDROID_SETUP_HASH;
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

function showSetup(bridge: AndroidBridge): Promise<void> {
  installTheme(getTheme(DEFAULT_THEME_ID));
  installFonts();
  return new Promise((resolve) => {
    const done = () => {
      markSeen();
      render(null, root);
      if (location.hash === SETUP_HASH) history.replaceState(null, '', '#/');
      resolve();
    };
    // 설정에서 열었으면 뒤로 가기로 설정에 돌아간다
    const back = location.hash === SETUP_HASH ? () => void goBack().then(done) : undefined;
    render(<SetupScreen bridge={bridge} onDone={done} onBack={back} />, root);
  });
}

async function main() {
  if (!isNativeAndroid()) {
    // 브라우저로 번들만 연 경우(vite dev): 웹 구현으로 대신한다
    await bootstrap({ root, platform: createWebPlatform({ appVersion: __APP_VERSION__ }) });
    return;
  }
  const bridge = await createNativeBridge();
  await endOrphanCapture(bridge);
  syncSystemBars();
  const android = leaveOnConnect(
    bridge,
    createAndroidPlatform(bridge),
    () => appSettings.value.leaveOnConnect,
  );
  const platform = wireBubble(bridge, android, () => ({
    alert: appSettings.value.bubbleAlert,
    collapseSec: appSettings.value.bubbleCollapseSec,
  }));

  // OCR은 앱 주입(T19 결정): 기능 코드의 ocrEngine()이 tesseract 대신 기기 안 ML Kit를 쓴다
  const ocr = createAndroidOcr(bridge);
  setOcrProvider(() => ocr);
  window.addEventListener('hashchange', () => {
    if (location.hash === SETUP_HASH) location.reload();
  });

  const perm = await bridge.device.permissions();
  if (location.hash === SETUP_HASH || !seen() || needsSetup(perm)) await showSetup(bridge);
  await bootstrap({ root, platform });
  syncColorMode(bridge, () => appSettings.value.colorMode);
  void wireQuickStart(bridge);
}

/** 시작 실패를 흰 화면 대신 보여 준다(네이티브 플러그인 이름 불일치 등) */
function showStartupError(e: unknown) {
  const msg = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  console.error('[uma] 시작 실패', e);
  render(
    // uma-style-ok: 테마를 불러오기 전 실패 화면이라 토큰을 쓸 수 없다
    <div style={{ padding: '24px', fontFamily: 'system-ui, sans-serif', lineHeight: 1.5 }}>
      <strong>앱을 시작하지 못했어요</strong>
      {/* uma-style-ok: 테마 전 실패 화면 */}
      <pre style={{ whiteSpace: 'pre-wrap', fontSize: '12px', marginTop: '12px' }}>{msg}</pre>
      <button type="button" onClick={() => location.reload()} style={{ marginTop: '12px' }}>
        다시 시도
      </button>
    </div>,
    root,
  );
}

main().catch(showStartupError);
