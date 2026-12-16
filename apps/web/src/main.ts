import { bootstrap, showStartupError } from '@uma/app';
import { createWebPlatform } from '@uma/platform';

const root = document.getElementById('app')!;
bootstrap({ root, platform: createWebPlatform({ appVersion: __APP_VERSION__ }) }).catch((e) =>
  showStartupError(root, e),
);
