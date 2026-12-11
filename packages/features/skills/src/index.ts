import { defineFeature } from '@uma/schema';
import { getStorage, lazyPage } from '@uma/runtime';
import { storeBackupSlice } from '@uma/storage';
import { m } from './messages.ts';
import { startSeeding } from './seed.ts';
import { prefsStore } from './store.ts';

/** 스킬 도감·조건 판정(SKL, T05) */
export default defineFeature({
  id: 'skills',
  title: m.title,
  icon: 'book',
  order: 500,
  route: '/skills',
  nav: { group: 'plan' },
  Page: lazyPage(() => import('./SkillsPage.tsx')),
  storage: [prefsStore],
  backup: storeBackupSlice(getStorage, { id: 'skills', title: '스킬 도감', stores: [prefsStore] }),
  setup: () => startSeeding(),
});
