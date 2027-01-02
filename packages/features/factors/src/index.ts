import { createLogger } from '@uma/core';
import { defineFeature } from '@uma/schema';
import { lazyPage, navigate } from '@uma/runtime';
import {
  addIndividualFromIntent,
  factorsBackupSlice,
  reconcileFactors,
  replaceAddedIndividual,
  undoAddIndividual,
} from './actions.ts';
import { cardNameOf } from './cards.ts';
import { m } from './messages.ts';
import { fillCardIds, linkRaising } from './raising.ts';
import { addRerollRound } from './reroll/actions.ts';
import { REROLL_PATH } from './reroll/paths.ts';
import { rerollsStore } from './reroll/store.ts';
import { deps, ensureCatalog } from './state.ts';
import {
  draftStore,
  filtersStore,
  individualsStore,
  inheritOnlyStore,
  prefsStore,
  raisingsStore,
} from './store.ts';

const log = createLogger('factors');

/**
 * 인자 평가(FAC, T12): 육성을 마친 개체의 인자를 사진·텍스트로 등록하고, 목표 기준으로 판정·점수를 낸다.
 * 다른 기능은 `factors.addIndividual`로 개체를, `factors.addRerollRound`로 재획득 회차를, `factors.linkRaising`으로 키운 정보를 넘기고, `@uma/feature-factors/selectors`로 읽는다.
 */
export default defineFeature({
  id: 'factors',
  title: m.title,
  icon: 'star',
  order: 520,
  route: '/factors',
  nav: { group: 'train' },
  Page: lazyPage(() => import('./FactorsPage.tsx')),
  storage: [
    ...[individualsStore, inheritOnlyStore, raisingsStore, rerollsStore],
    ...[draftStore, prefsStore, filtersStore],
  ],
  backup: factorsBackupSlice(deps),
  intents: {
    'factors.addIndividual': async (payload) =>
      addIndividualFromIntent(
        deps(),
        payload,
        await ensureCatalog(),
        payload.cardId && !payload.name?.trim() ? await cardNameOf(payload.cardId) : null,
      ),
    'factors.replaceAddedIndividual': async (payload) =>
      replaceAddedIndividual(
        deps(),
        payload,
        await ensureCatalog(),
        payload.cardId && !payload.name?.trim() ? await cardNameOf(payload.cardId) : null,
      ),
    'factors.undoAddIndividual': async ({ individualId }) => ({
      removed: await undoAddIndividual(deps(), individualId),
    }),
    'factors.addRerollRound': async (payload) =>
      addRerollRound(deps(), payload, await ensureCatalog()),
    'factors.linkRaising': (payload) => linkRaising(deps(), payload),
  },
  commands: () => [
    {
      id: 'factors.open',
      title: m.command.open,
      icon: 'star',
      group: '이동',
      keywords: ['인자', '부모', '평가'],
      run: () => navigate('/factors'),
    },
    {
      id: 'factors.add',
      title: m.command.add,
      icon: 'plus',
      group: '이동',
      keywords: ['인자', '개체', '등록'],
      run: () => navigate('/factors/new'),
    },
    {
      id: 'factors.reroll',
      title: m.command.reroll,
      icon: 'compare',
      group: '이동',
      keywords: ['인자', '재획득', '비교'],
      run: () => navigate(REROLL_PATH),
    },
  ],
  setup() {
    // 지난 실행에서 끊긴 저장·삭제가 남긴 사진 참조를 정리한다(화면을 막지 않게 뒤에서)
    void reconcileFactors(deps()).catch((e) => log.warn('인자 평가 사진 정리 실패', e));
    // 육성 카드를 채우지 않던 때에 연결한 개체(D347)
    void fillCardIds(deps()).catch((e) => log.warn('육성 카드 채우기 실패', e));
  },
});
