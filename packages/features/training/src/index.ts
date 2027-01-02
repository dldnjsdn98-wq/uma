import { defineFeature } from '@uma/schema';
import { getStorage, lazyPage, navigate } from '@uma/runtime';
import { storeBackupSlice } from '@uma/storage';
import { m } from './messages.ts';
import {
  aiDeviceStore,
  aiStore,
  facesStore,
  myEventsStore,
  runFacesStore,
  sessionsStore,
  settingsStore,
} from './store.ts';

/**
 * 육성 도우미(TRN, T15): 육성 중 게임 화면을 보기만 하며 진행·스킬 힌트·남은 서포트 이벤트를 보여 준다.
 * 화면 인식은 데스크톱·웹(화면 공유)에서, 오버레이 창은 데스크톱에서만. 기록은 수동으로도 쓸 수 있다.
 * 받는 intent: training.saveUnknownEvent(TRN-10)·setPaused·askAi(TRN-17)·connect·overlayAction(T19b)·getBudgetSnapshot(B19). 보내는 것: skillBudget.importCandidates(T13), factors.addIndividual(T12).
 */
export default defineFeature({
  id: 'training',
  title: m.title,
  icon: 'activity',
  order: 400,
  route: '/training',
  nav: { group: 'train' },
  // 데스크톱·안드로이드에서만 보인다(docs/05 3장, UI/UX #24). 웹판에는 오버레이 창이 없다
  requires: ['overlayWindow'],
  Page: lazyPage(() => import('./TrainingPage.tsx')),
  storage: [
    sessionsStore,
    settingsStore,
    myEventsStore,
    aiStore,
    aiDeviceStore,
    facesStore,
    runFacesStore,
  ],
  backup: storeBackupSlice(getStorage, {
    id: 'training',
    title: m.title,
    // aiDeviceStore는 넣지 않는다: 동의는 이 기기의 키와 함께 있어야 한다. 얼굴의 서명도 이 기기에만 둔다(TRN-18)
    stores: [sessionsStore, settingsStore, myEventsStore, aiStore],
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
  intents: {
    // 오버레이·버블의 [다시 시작](UI 점검 #10)
    'training.setPaused': async ({ paused }) => {
      const { pauseLive } = await import('./state.ts');
      pauseLive(paused);
    },
    // 안드로이드 빠른 설정 타일·바로 가기(T19b)
    'training.connect': async () => {
      navigate('/training');
      const { connectGame } = await import('./connect.ts');
      await connectGame();
    },
    // 버블의 [AI에게 물어보기](TRN-17). 답은 오버레이 내용으로 간다
    'training.askAi': async () => {
      const { askAi } = await import('./ask/ask-state.ts');
      void askAi();
    },
    // 버블 패널의 그 밖의 단추(T19b): 저장한 덱과 잇기, 결과 인자 등록
    'training.overlayAction': async ({ type }) => {
      const { runPanelAction } = await import('./panel-actions.ts');
      runPanelAction(type);
    },
    // 구입장이 지금 Pt와 받은 힌트를 읽는다(B19). 상태를 바꾸지 않는다
    'training.getBudgetSnapshot': async () => {
      const { getBudgetSnapshot } = await import('./budget-snapshot.ts');
      return getBudgetSnapshot();
    },
    // 오버레이·버블의 [이 이벤트 저장](TRN-10): 육성 도우미로 가서 저장 대화상자를 연다(자동 저장 아님)
    'training.saveUnknownEvent': async () => {
      navigate('/training');
      const { requestSaveEvent } = await import('./state.ts');
      requestSaveEvent();
    },
  },
  async setup() {
    const [
      { initTraining, persistNow, wireRunFaces },
      { wireOverlay },
      { wireScreenMarks },
      { wireAsk },
      { wireDeckMatch },
      { wireParentUse },
      { wireJoinDeck },
    ] = await Promise.all([
      import('./state.ts'),
      import('./overlay-state.ts'),
      import('./screen-marks.ts'),
      import('./ask/ask-state.ts'),
      import('./deck-match-state.ts'),
      import('./parent-use.ts'),
      import('./join-deck.ts'),
    ]);
    void initTraining();
    const off = wireOverlay();
    const offMarks = wireScreenMarks();
    const offAsk = wireAsk();
    const offMatch = wireDeckMatch();
    const offUse = wireParentUse();
    const offJoin = wireJoinDeck();
    const offFaces = wireRunFaces();
    return () => {
      off?.();
      offMarks?.();
      offAsk?.();
      offMatch();
      offUse();
      offJoin();
      offFaces();
      void persistNow();
    };
  },
});
