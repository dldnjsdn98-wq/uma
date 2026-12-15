import { defineFeature } from '@uma/schema';
import { backupSlices, getPlatform, getStorage, lazyPage } from '@uma/runtime';
import { storeBackupSlice } from '@uma/storage';
import { settingsStore } from './settings.ts';
import { backupSettingsStore } from './backup-store.ts';
import { onboardingStore } from './onboarding.ts';
import { krCalibrationStore } from './kr-calibration.ts';
import { startAutoBackupScheduler } from './auto-backup.ts';

export { Shell, whenSettingsLoaded } from './Shell.tsx';
export { resolveRoute, menuFeatures, routableFeatures, menuSections } from './nav.ts';
export { settingsStore, type AppSettings } from './settings.ts';
export { krCalibrationStore } from './kr-calibration.ts';

/** 셸이 맡는 화면(설정)과 store. 메뉴에는 없고 상단 바 ⚙에서 연다. */
export default defineFeature({
  id: 'shell',
  title: '설정',
  icon: 'settings',
  order: 1000,
  route: '/settings',
  nav: { hidden: true },
  Page: lazyPage(() => import('./SettingsPage.tsx')),
  storage: [settingsStore, backupSettingsStore, onboardingStore, krCalibrationStore],
  // shell.backup(자동 백업 설정)·shell.onboarding(첫 실행 둘러보기)은 기기마다 달라 백업에 넣지 않는다
  backup: storeBackupSlice(getStorage, {
    id: 'shell',
    title: '설정',
    stores: [settingsStore, krCalibrationStore],
  }),
  setup() {
    const folder = getPlatform().backupFolder;
    if (!folder) return;
    const store = getStorage().single(backupSettingsStore);
    return startAutoBackupScheduler({
      folder,
      slices: backupSlices,
      getSettings: () => store.get(),
      markDone: async (at) => void (await store.update((s) => ({ ...s, lastAutoAt: at }))),
    });
  },
});
