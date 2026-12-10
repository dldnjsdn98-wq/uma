import { defineFeature } from '@uma/schema';
import { getStorage, lazyPage } from '@uma/runtime';
import { storeBackupSlice } from '@uma/storage';
import { settingsStore } from './settings.ts';

export { Shell } from './Shell.tsx';
export { resolveRoute, visibleFeatures } from './nav.ts';
export { settingsStore, type AppSettings } from './settings.ts';

/** 셸이 맡는 화면(설정)과 store. 메뉴 아래쪽에 놓인다. */
export default defineFeature({
  id: 'shell',
  title: '설정',
  icon: 'settings',
  order: 1000,
  route: '/settings',
  nav: 'footer',
  Page: lazyPage(() => import('./SettingsPage.tsx')),
  storage: [settingsStore],
  backup: storeBackupSlice(getStorage, { id: 'shell', title: '설정', stores: [settingsStore] }),
});
