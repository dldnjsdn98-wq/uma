import { bootstrap } from '@uma/app';
import { createWebPlatform } from '@uma/platform';

void bootstrap({
  root: document.getElementById('app')!,
  platform: createWebPlatform({ appVersion: __APP_VERSION__ }),
});
