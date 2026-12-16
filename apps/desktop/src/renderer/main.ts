import { bootstrap } from '@uma/app';
import { createElectronPlatform, createWebPlatform } from '@uma/platform';
import { showStartupError } from './startup-error.tsx';

const root = document.getElementById('app')!;
const bridge = window.umaDesktop;
// 시작이 실패하면(저장소 열기 실패 등) 흰 화면으로 두지 않고 다시 시도할 수 있게 한다.
bootstrap({
  root,
  // 다리가 없으면(브라우저로 렌더러만 연 경우) 웹 구현으로 대신한다.
  platform: bridge
    ? createElectronPlatform(bridge)
    : createWebPlatform({ appVersion: __APP_VERSION__ }),
}).catch((e: unknown) => showStartupError(root, e));
