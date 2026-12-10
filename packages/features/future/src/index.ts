import { defineFeature } from '@uma/schema';
import { getStorage, lazyPage } from '@uma/runtime';
import { storeBackupSlice } from '@uma/storage';
import { m } from './messages.ts';
import { futureOverridesStore, futurePlanStore } from './store.ts';

/**
 * 미래시 계산기(FUT, T14): 재화 수입·픽업 계획·가챠 기대값·이벤트 미래시.
 * 다른 기능과는 intent(goal.setActive)와 selectors(futureEvents)로만 연결한다.
 */
export default defineFeature({
  id: 'future',
  title: m.title,
  icon: 'calendar',
  order: 600,
  route: '/future',
  nav: { group: 'tools' },
  Page: lazyPage(() => import('./FuturePage.tsx')),
  storage: [futurePlanStore, futureOverridesStore],
  backup: storeBackupSlice(getStorage, {
    id: 'future',
    title: '미래시 계획',
    stores: [futurePlanStore, futureOverridesStore],
  }),
});
