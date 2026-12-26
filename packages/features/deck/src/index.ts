import { defineFeature } from '@uma/schema';
import { getStorage, lazyPage } from '@uma/runtime';
import { storeBackupSlice } from '@uma/storage';
import { handleDesignFor, handleSetFactorExcluded, watchGoals } from './actions.ts';
import { m } from './messages.ts';
import { deckStore, shownDeckStore } from './store.ts';

/**
 * 인자작 덱 + 목표 기반 자동 설계(DECK, T07). 현재 목표(activeGoalProfile)의 핵심 스킬을
 * 흰 인자로 남길 수 있는 서포트 조합을 보유·돌파 기준으로 추천한다.
 * 받는 intent: deck.designFor(가계도의 '새로 육성할 개체'), deck.wantSkills(완성 주자 분석의 [덱에서 카드 찾기]),
 * deck.setFactorExcluded(인자 평가에서 고른, 이 목표의 인자작에서 뺄 스킬).
 */
export default defineFeature({
  id: 'deck',
  title: m.title,
  icon: 'deck',
  order: 450,
  route: '/deck',
  nav: { group: 'plan' },
  Page: lazyPage(() => import('./DeckPage.tsx')),
  storage: [deckStore, shownDeckStore],
  backup: storeBackupSlice(getStorage, { id: 'deck', title: '인자작 덱', stores: [deckStore] }),
  setup: () => watchGoals(),
  intents: {
    'deck.designFor': handleDesignFor,
    'deck.setFactorExcluded': handleSetFactorExcluded,
    // 스킬 데이터와 덱 계산을 쓰므로 부를 때 불러온다
    'deck.wantSkills': async (p) => (await import('./cases/want.ts')).handleWantSkills(p),
  },
});
