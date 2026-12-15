import { defineFeature } from '@uma/schema';
import { getStorage, lazyPage, navigate } from '@uma/runtime';
import { storeBackupSlice } from '@uma/storage';
import { m } from './messages.ts';
import { myEventsStore, sessionsStore, settingsStore } from './store.ts';

/**
 * 육성 도우미(TRN, T15): 육성 중 게임 화면을 보기만 하며 진행·스킬 힌트·남은 서포트 이벤트를 보여 준다.
 * 화면 인식은 데스크톱·웹(화면 공유)에서, 오버레이 창은 데스크톱에서만. 기록은 수동으로도 쓸 수 있다.
 * 내놓는 intent·selector 없음. 보내는 것: skillBudget.importCandidates(T13), factors.addIndividual(T12).
 */
export default defineFeature({
  id: 'training',
  title: m.title,
  icon: 'activity',
  order: 400,
  route: '/training',
  nav: { group: 'train' },
  Page: lazyPage(() => import('./TrainingPage.tsx')),
  storage: [sessionsStore, settingsStore, myEventsStore],
  backup: storeBackupSlice(getStorage, {
    id: 'training',
    title: m.title,
    stores: [sessionsStore, settingsStore, myEventsStore],
  }),
  commands: () => [
    {
      id: 'training.open',
      title: m.title,
      icon: 'activity',
      group: '이동',
      keywords: ['육성', '힌트', '이벤트', '오버레이', '선택지'],
      run: () => navigate('/training'),
    },
  ],
  async setup() {
    const { initTraining, wireOverlay, persistNow } = await import('./state.ts');
    void initTraining();
    const off = wireOverlay();
    return () => {
      off?.();
      void persistNow();
    };
  },
});
