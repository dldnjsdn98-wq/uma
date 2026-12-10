import { defineFeature } from '@uma/schema';
import { getStorage, lazyPage } from '@uma/runtime';
import { storeBackupSlice } from '@uma/storage';
import { settingsStore } from './settings.ts';

export { Shell } from './Shell.tsx';
export { resolveRoute, menuFeatures, routableFeatures, menuSections } from './nav.ts';
export { settingsStore, type AppSettings } from './settings.ts';

/** 셸이 맡는 화면(설정)과 store. 메뉴에는 없고 상단 바 ⚙에서 연다. */
export default defineFeature({
  id: 'shell',
  title: '설정',
  icon: 'settings',
  order: 1000,
  route: '/settings',
  nav: { hidden: true },
  Page: lazyPage(() => import('./SettingsPage.tsx')),
  storage: [settingsStore],
  backup: storeBackupSlice(getStorage, { id: 'shell', title: '설정', stores: [settingsStore] }),
});
