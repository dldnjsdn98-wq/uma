import { defineFeature } from '@uma/schema';
import { getStorage, lazyPage } from '@uma/runtime';
import { storeBackupSlice } from '@uma/storage';
import { applyOwnership } from './actions.ts';
import { loadCollectionData } from './data.ts';
import { m } from './messages.ts';
import { ownershipStore } from './store.ts';

/** 보유 관리(COL): 육성 우마무스메·서포트 보유와 SSR 돌파. */
export default defineFeature({
  id: 'collection',
  title: m.title,
  icon: 'cards',
  order: 20,
  route: '/collection',
  nav: { group: 'prepare' },
  Page: lazyPage(() => import('./CollectionPage.tsx')),
  storage: [ownershipStore],
  backup: storeBackupSlice(getStorage, {
    id: 'collection',
    title: '보유 목록',
    stores: [ownershipStore],
  }),
  // 보유 selector(ready·hasSupport 등)를 어느 화면에서 먼저 읽어도 바로 준비되게 미리 불러온다
  setup() {
    void loadCollectionData().catch(() => undefined);
  },
  intents: {
    'collection.applyOwnership': (diff) => applyOwnership(diff),
  },
});
