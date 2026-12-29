/**
 * 인자 평가가 공개하는 읽기 전용 값(다른 기능은 `@uma/feature-factors/selectors`만 import).
 * 개체를 더하려면 intent `factors.addIndividual`을 보낸다.
 */
import { computed, type ReadonlySignal } from '@preact/signals';
import type { MergedRaising } from '@uma/domain/factors';
import type { FactorIndividual, FactorRaising, FactorRaisingInput } from '@uma/schema/factors';
import type { GoalProfile } from '@uma/schema/goal';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { scoreAll, sortScored, type ScoredIndividual } from './model.ts';
import { previewRaising } from './raising.ts';
import { catalog, ensureCatalog, guideStatsFor, individuals, loaded, raisings } from './state.ts';

export { keepIndividualsUsed } from './in-use.ts';
export type { ScoredIndividual } from './model.ts';
export { rerollPickFor, type RerollReading } from './reroll/bubble-pick.ts';
export type { RerollPickSummary } from './reroll/pick-text.ts';

/** 판정 기준 없이 점수만 볼 때 쓰는 기준(최소 조건 없음) */
const NO_CRITERIA = { minSkills: 0, minHidden: 0, required: [] };

export const factorIndividuals: {
  /** 저장된 개체(최근 수정 순) */
  list: ReadonlySignal<readonly FactorIndividual[]>;
  /** 처음 불러오기가 끝났는지 */
  ready: ReadonlySignal<boolean>;
  byId(id: string): FactorIndividual | undefined;
  /**
   * 목표 프로필 기준 판정·목표 적합 점수(점수 내림차순). 능력치는 목표에 맞는 공략의 목표 스탯(없으면 코스 추정). 인자 사전을 아직 못 읽었으면 []이고,
   * 읽으면 다시 계산된다(computed 안에서 부르면 반응형). 사용자 판정 기준은 넣지 않는다.
   */
  scored(profile: GoalProfile | null): readonly ScoredIndividual[];
  /** 현재 목표 기준 scored */
  active: ReadonlySignal<readonly ScoredIndividual[]>;
} = {
  list: computed(() => individuals.value),
  ready: computed(() => loaded.value),
  byId: (id) => individuals.value.find((i) => i.id === id),
  scored(profile) {
    const cat = catalog.value;
    if (!cat) {
      void ensureCatalog();
      return [];
    }
    return sortScored(
      scoreAll(individuals.value, cat, profile, NO_CRITERIA, guideStatsFor(profile)),
      'score',
    );
  },
  active: computed(() => factorIndividuals.scored(activeGoalProfile.value)),
};

/** 개체를 키운 정보(FAC-12). 넣거나 바꾸려면 intent `factors.linkRaising`을 보낸다 */
export const factorRaisings: {
  /** 처음 불러오기가 끝났는지. 끝나기 전에는 byId가 undefined여도 '없음'이 아니다 */
  ready: ReadonlySignal<boolean>;
  byId(individualId: string): FactorRaising | undefined;
  /** 연결하면 될 값과, 보낼 쪽이 몰라서 앞의 값이 남는 칸(묻는 창에 보일 것, D170) */
  preview(individualId: string, raising: FactorRaisingInput): MergedRaising;
} = {
  ready: computed(() => raisings.value !== null),
  byId: (id) => raisings.value?.get(id),
  preview: (id, raising) =>
    previewRaising(raisings.value?.get(id), raising, (p) =>
      individuals.value.some((i) => i.id === p),
    ),
};
