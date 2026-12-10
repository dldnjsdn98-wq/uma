import { bootstrap } from '@uma/app';
import { createElectronPlatform, createWebPlatform } from '@uma/platform';

const bridge = window.umaDesktop;
void bootstrap({
  root: document.getElementById('app')!,
  // 다리가 없으면(브라우저로 렌더러만 연 경우) 웹 구현으로 대신한다.
  platform: bridge
    ? createElectronPlatform(bridge)
    : createWebPlatform({ appVersion: __APP_VERSION__ }),
});
