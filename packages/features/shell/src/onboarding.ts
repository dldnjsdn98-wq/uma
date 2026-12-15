import { signal } from '@preact/signals';
import { z } from 'zod';
import { defineStore } from '@uma/storage';

/**
 * 첫 실행 둘러보기(APP-05) 상태. store `shell.onboarding`.
 * 기기마다 화면 구성(데스크톱·폰)이 달라 백업에는 넣지 않는다(기기마다 한 번 본다).
 */
export const onboardingSchema = z.object({
  /** 마지막으로 본 둘러보기 판(0 = 아직 안 봄) */
  tourVersion: z.number().int().min(0),
  /** 마지막으로 닫은 시각(ISO) */
  closedAt: z.string().nullable(),
  /** 끝까지 보지 않고 건너뛰었는지 */
  skipped: z.boolean(),
});
export type OnboardingState = z.infer<typeof onboardingSchema>;

export const onboardingStore = defineStore<OnboardingState>({
  name: 'shell.onboarding',
  version: 1,
  schema: onboardingSchema,
  defaults: () => ({ tourVersion: 0, closedAt: null, skipped: false }),
});

/** 지금 둘러보기 판. 단계를 크게 바꾸면 올려서 한 번 더 보여 준다. */
export const TOUR_VERSION = 1;

/**
 * 자동으로 띄울지. 저장된 판이 지금보다 낮으면 띄운다.
 * 자동화 브라우저(navigator.webdriver: e2e·스크린샷 도구)에서는 다른 화면을 가리지 않게 띄우지 않는다.
 */
export function shouldAutoShowTour(state: OnboardingState, automated: boolean): boolean {
  return !automated && state.tourVersion < TOUR_VERSION;
}

/** 둘러보기 열림(설정·명령 팔레트의 "다시 보기"가 연다) */
export const tourOpen = signal(false);

export function openTour(): void {
  tourOpen.value = true;
}
