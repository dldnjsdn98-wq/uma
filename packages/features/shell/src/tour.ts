import { z } from 'zod';
import { defineStore } from '@uma/storage';

/**
 * 첫 실행 둘러보기(APP-05, docs/05 2장): 처음 실행할 때 3장을 한 번 보여 준다.
 * 기기마다 따로 둔다(백업에 넣지 않는다).
 */
export const tourStore = defineStore<{ seen: boolean }>({
  name: 'shell.tour',
  version: 1,
  schema: z.object({ seen: z.boolean() }),
  defaults: () => ({ seen: false }),
});

export interface TourStep {
  title: string;
  body: string;
  /** 이 장에서 바로 열 화면 */
  action?: { label: string; route: string };
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    title: '목표부터 정해요',
    body: '목표 레이스나 대회를 고르면 덱·가계도·스킬 추천이 그 목표에 맞춰져요.',
    action: { label: '목표 열기', route: '/goal' },
  },
  {
    title: '가진 카드를 알려 주세요',
    body: '보유 화면에서 체크하거나, 가져오기로 사진·게임 화면에서 한꺼번에 등록해요.',
    action: { label: '보유 열기', route: '/collection' },
  },
  {
    title: '설명은 ⓘ에 있어요',
    body: 'ⓘ에 마우스를 올리거나 누르면 설명이 나와요. 둘러보기는 설정에서 다시 볼 수 있어요.',
  },
];
