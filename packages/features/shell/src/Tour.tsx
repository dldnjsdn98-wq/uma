import { useEffect } from 'preact/hooks';
import { persisted, usePlatform } from '@uma/runtime';
import { StepDialog, type StepDialogStep } from '@uma/ui';
import { onboardingStore, shouldAutoShowTour, TOUR_VERSION, tourOpen } from './onboarding.ts';
import { tourMessages as t } from './tour-messages.ts';

const onboarding = persisted(onboardingStore);

/** 둘러보기 단계. 실시간 화면 인식이 되는 기기(데스크톱·안드로이드)는 육성 도우미를 소개한다. */
export function tourSteps(liveCapture: boolean): StepDialogStep[] {
  const s = t.steps;
  const train = liveCapture ? s.trainLive : s.trainWeb;
  return [
    { icon: 'users', title: s.collection.title, body: s.collection.body },
    { icon: 'target', title: s.goal.title, body: s.goal.body },
    { icon: 'tree', title: s.plan.title, body: s.plan.body },
    { icon: liveCapture ? 'activity' : 'star', title: train.title, body: train.body },
  ];
}

const isAutomated = () => typeof navigator !== 'undefined' && navigator.webdriver === true;

/** 첫 실행 둘러보기(APP-05). 셸이 한 번 둔다. */
export function Tour() {
  const platform = usePlatform();
  const loaded = onboarding.loaded.value;

  useEffect(() => {
    if (loaded && shouldAutoShowTour(onboarding.value.value, isAutomated())) tourOpen.value = true;
  }, [loaded]);

  const close = (reason: 'done' | 'skip') => {
    tourOpen.value = false;
    void onboarding
      .set({
        tourVersion: TOUR_VERSION,
        closedAt: new Date().toISOString(),
        skipped: reason === 'skip',
      })
      .catch(() => {});
  };

  return (
    <StepDialog
      open={tourOpen.value}
      steps={tourSteps(platform.has('screenCapture'))}
      onClose={close}
      labels={{ ...t.labels, progress: t.progress }}
    />
  );
}
