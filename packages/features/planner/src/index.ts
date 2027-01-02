import { defineFeature } from '@uma/schema';
import { getStorage, lazyPage } from '@uma/runtime';
import { storeBackupSlice } from '@uma/storage';
import { m } from './messages.ts';
import { plannerFiltersStore, plannerStore } from './store.ts';

const stores = [plannerStore, plannerFiltersStore];

/**
 * 가계도 설계 + 목표 기반 자동 설계(PLN, T09). 현재 목표의 주자·대회·핵심 스킬로 가계도를 자동 설계하고,
 * 실제 개체(인자 평가)·보유 의상·대여 이력을 후보 부모로 쓴다. 탐색은 Worker에서 돌린다.
 * 보내는 intent: deck.designFor(새로 육성할 개체).
 */
export default defineFeature({
  id: 'planner',
  title: m.title,
  icon: 'tree',
  order: 400,
  route: '/planner',
  nav: { group: 'plan' },
  Page: lazyPage(() => import('./PlannerPage.tsx')),
  storage: stores,
  backup: storeBackupSlice(getStorage, { id: 'planner', title: '가계도', stores }),
});
