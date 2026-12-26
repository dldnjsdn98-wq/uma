/** 덱 탐색의 입력과 결과. `balancedDeck`(탐욕)과 `bestDeck`(완전 탐색)이 함께 쓴다 */
import type { SupportType } from '@uma/schema/data';
import type { SkillCategory, StatWeights } from '@uma/schema/goal';
import type { LimitBreakStep, PerfGroup } from '../support-perf/index.ts';

export type Route = 'hint' | 'event';
export type PerfScores = Readonly<Record<PerfGroup, number | null>>;

/** 덱 후보 카드 */
export interface DeckCandidate {
  id: string;
  characterId: string | null;
  type: SupportType;
  rarity: number;
  owned: boolean;
  /** 보유 카드로 쓸 때의 돌파 단계(미보유는 무시) */
  step: LimitBreakStep;
  /** 이 카드가 주는 스킬(힌트·이벤트) */
  skills: readonly { id: string; route: Route }[];
  /**
   * 함께 얻을 수 있는 스킬 묶음들(이벤트 선택지가 갈리는 카드). 덱은 그중 하나로 쓴다.
   * 없으면 `skills`를 모두 함께 얻는다고 본다
   */
  options?: readonly (readonly string[])[];
  /** 보유 카드로 쓸 때 상대 성능(내 돌파). 미보유면 null */
  perf: PerfScores | null;
  /** 대여(풀돌)로 쓸 때 상대 성능 */
  rentalPerf: PerfScores;
}

/** 스킬 가치. value 0 이하는 무시한다 */
export interface DeckSkill {
  id: string;
  value: number;
  /** 필수: 가치와 별개로 사전식 최우선 */
  must: boolean;
  category?: SkillCategory;
  /** 같은 분야 체감에서 빼기(분야 수에는 센다). 목표 핵심 대상 */
  noDecay?: boolean;
  /** 목표 핵심 대상(필수 다음 우선). `bestDeck`만 본다 */
  core?: boolean;
  /** 핵심 대상 중 공략이 적은 스킬. 나머지 핵심보다 먼저 챙긴다 */
  guide?: boolean;
}

export interface DeckWeights {
  skill: number;
  hint: number;
  pt: number;
  training: number;
}

/** 현행 기본 가중치 */
export const BALANCED_WEIGHTS: Readonly<DeckWeights> = {
  skill: 40,
  hint: 20,
  pt: 25,
  training: 15,
};

export interface Diminishing {
  softCap: number;
  decay: number;
}

export interface DeckSearchOptions {
  weights?: Partial<DeckWeights>;
  /** 같은 유형 감점 계수(현행 0.35) */
  sameTypePenalty?: number;
  /** 다중 시작 수(필수를 가진 카드 중, 현행 24). `balancedDeck`만 본다 */
  multiStart?: number;
  slots?: number;
  rentalSlots?: number;
  /** 경로별 계수(획득 확률). 현행 덱 추천은 둘 다 1 */
  routeFactor?: Readonly<Record<Route, number>>;
  /** 쓸 수 없는 캐릭터(인자작 대상 본인) */
  excludedCharacters?: readonly string[];
  /** 이미 확보한 스킬(인자작 대상 본체) */
  covered?: readonly string[];
  /** 먼저 넣을 카드(수동 지정). rental이면 대여 칸으로, slot은 보유 카드를 둘 칸(0부터, 대여 칸 제외) */
  fixed?: readonly { cardId: string; rental?: boolean; slot?: number }[];
  /** `bestDeck`이 성능을 올리려고 덜 챙겨도 되는 핵심 수(필수와 공략 스킬은 그대로). 기본 0 */
  coreLoss?: number;
  /** false면 `fixed`만 놓고 남는 칸을 채우지 않는다. 기본 true */
  fill?: boolean;
  /** 같은 분야 체감(분야 → 규칙). 없으면 체감 없음 */
  diminishing?: Readonly<Partial<Record<SkillCategory, Diminishing>>>;
  /** 목표 스탯 비중. statBalance > 0일 때 성능 묶음에 유형 보정 */
  statWeights?: StatWeights;
  /** `bestDeck`이 살펴볼 마디 수. 넘으면 그때까지의 최고를 주고 `proven`이 false다. 기본은 끝까지 */
  budget?: number;
  /** 0~1. 0이면 보정 없음(현행) */
  statBalance?: number;
}

export interface SkillGain {
  skillId: string;
  route: Route;
  /** 체감·경로 계수를 적용한 가치 */
  value: number;
  must: boolean;
}

export type PickReason = 'fixed' | 'must' | 'fresh' | 'performance';

export interface DeckRow {
  cardId: string;
  /** 대여 칸(풀돌)으로 쓰는지 */
  rental: boolean;
  owned: boolean;
  step: LimitBreakStep;
  /** 이 카드로 새로 얻는 스킬(고를 때 기준) */
  gains: readonly SkillGain[];
  /** 이미 다른 카드·본체로 얻는 스킬 */
  overlap: readonly string[];
  parts: Readonly<Record<'skill' | PerfGroup, number | null>>;
  total: number;
  sameType: number;
  multiplier: number;
  reason: PickReason;
}

export interface DeckSearchResult {
  /** slots-1칸은 보유, 마지막 칸은 대여. 빈칸 null */
  slots: readonly (DeckRow | null)[];
  covered: ReadonlySet<string>;
  required: readonly string[];
  requiredCovered: number;
  missingRequired: readonly string[];
  total: number;
  /** 핵심 스킬을 더 챙기는 덱이 없음을 확인했는지(`bestDeck`). 탐욕 탐색이면 false */
  proven: boolean;
}
