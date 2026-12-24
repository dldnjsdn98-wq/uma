/**
 * 시나리오마다 다른 훈련 메뉴의 값(TRN-13 3단계). 시나리오 하나 = `scenarios/`의 파일 하나이고 여기에 이어 준다.
 * 추천 규칙은 한국어 공략이나 게임 화면에서 근거를 확인한 것만 둔다(지시서 T21 결정 기록)
 */
import type { AdviceRule } from './rules.ts';
import { islandDeadline, islandPlan, type IslandPlan } from './scenarios/island.ts';
import type { TrainingMenuRead } from './types.ts';

/** 화면에서 읽은 시나리오 값 */
export type ScenarioPlan = IslandPlan;

export const scenarioPlan = (menus: readonly TrainingMenuRead[]): ScenarioPlan | null =>
  islandPlan(menus);

/** 시나리오 마감 */
export const SCENARIO_RULES: readonly AdviceRule[] = [islandDeadline];
