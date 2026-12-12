import { effect } from '@preact/signals';
import { setKrJpUserAnchors } from '@uma/data';
import { defineFeature } from '@uma/schema';
import { backupSlices, getPlatform, getStorage, lazyPage } from '@uma/runtime';
import { storeBackupSlice } from '@uma/storage';
import { settingsStore } from './settings.ts';
import { backupSettingsStore } from './backup-store.ts';
import { startAutoBackupScheduler } from './auto-backup.ts';
import { krJpUserAnchors } from './selectors.ts';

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
  storage: [settingsStore, backupSettingsStore],
  // shell.backup(자동 백업 설정)은 기기마다 달라 백업에 넣지 않는다
  backup: storeBackupSlice(getStorage, { id: 'shell', title: '설정', stores: [settingsStore] }),
  setup() {
    // 격차 보정(DOM-08)을 데이터 클라이언트에 알린다. 카탈로그의 한국 예상일이 이 값을 쓴다
    const stopAnchors = effect(() => setKrJpUserAnchors(krJpUserAnchors.value));
    const folder = getPlatform().backupFolder;
    if (!folder) return stopAnchors;
    const store = getStorage().single(backupSettingsStore);
    const stopBackup = startAutoBackupScheduler({
      folder,
      slices: backupSlices,
      getSettings: () => store.get(),
      markDone: async (at) => void (await store.update((s) => ({ ...s, lastAutoAt: at }))),
    });
    return () => {
      stopAnchors();
      stopBackup();
    };
  },
});
