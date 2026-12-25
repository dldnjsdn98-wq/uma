/** 가계도 탐색의 입력·한도·목적 함수·결과 자료형 */
import type { AffinityBreakdown, AffinityIndex } from '../affinity/index.ts';
import type { AptitudeKey } from '../grades/index.ts';
import type { Draft } from '../lineage/draft.ts';
import type { LineageFailure } from '../lineage/errors.ts';
import type { RentalStage } from '../lineage/ownership.ts';
import type { IndividualSource, LineagePlan, TopEntry } from '../lineage/plan.ts';
import type { RentalRecord } from '../lineage/rental.ts';
import type { LineageRace } from '../lineage/targets.ts';
import type { LineageCard } from '../lineage/tree.ts';
import type { RequiredGroup } from './required.ts';

export interface SearchLimits {
  /** 커버리지 마스크별 빔 폭 */
  beam: number;
  /** 윗세대 검증 상한 */
  lineageLimit: number;
  /** 증조·현조 후보 쌍 상한(위치마다) */
  pairLimit: number;
  /** 돌려줄 대안 수 */
  alternatives: number;
}
export const DEFAULT_LIMITS: SearchLimits = {
  beam: 40,
  lineageLimit: 300,
  pairLimit: 40,
  alternatives: 3,
};

/** 목표 기반 목적 함수(없으면 상성만) */
export interface SearchObjective {
  /** 상성 가중치(빔 점수에 곱한다) */
  affinityWeight: number;
  /**
   * 칸에 후보를 둘 때 가점(가중 적용, 상성 제외). 빔 순서를 정하는 어림값.
   * 조부모 칸의 가점(slotBound도)은 후보와 부모의 캐릭터에만 달려 있어야 한다: 정밀 탐색이 같은 캐릭터의
   * 다른 의상과 네 조부모 칸에 같은 값을 쓴다
   */
  slotBonus(entry: TopEntry, slot: number, top?: readonly (TopEntry | null | undefined)[]): number;
  /**
   * 정밀 탐색 상한용 칸 가점: 완성 가계도 평가(evaluate)에서 그 칸이 낼 수 있는 몫보다 작지 않아야 한다.
   * 없으면 slotBonus를 쓴다
   */
  slotBound?(entry: TopEntry, slot: number, top?: readonly (TopEntry | null | undefined)[]): number;
  /** 정밀 탐색 상한에 더하는 상수(칸과 무관하게 평가에 들어가는 몫) */
  boundConstant?: number;
  /** 완성 가계도 평가(정렬 기준 total) */
  evaluate(
    plan: LineagePlan,
    top: readonly (TopEntry | null)[],
    affinity: AffinityBreakdown,
  ): ObjectiveScore;
}
export interface ObjectiveScore {
  total: number;
  /** skill = 도달 가능 상한 대비(0~100, 여러 출처면 넘을 수 있다), skillRaw = 전체 목표 가치 대비 기대값(0~100) */
  parts: { affinity: number; skill: number; skillRaw: number; red: number; newTrainings: number };
}

export interface SearchInput {
  runner: LineageCard;
  /** 출시(또는 미출시 포함) 카드 */
  cards: readonly LineageCard[];
  isOwned: (cardId: string) => boolean;
  affinity: AffinityIndex;
  race: LineageRace;
  /** 부모·조부모가 남길 대회용 적인자(기본: 거리) */
  output?: AptitudeKey;
  required?: readonly RequiredGroup[];
  rental?: RentalRecord | null;
  draft?: Draft;
  /** 실제 개체(인자 평가) 후보 */
  individuals?: readonly IndividualSource[];
  /** 정밀 탐색이 고정하는 부분 배치(칸 → 후보 키) */
  exactSlots?: Readonly<Record<number, string>>;
  searchBranch?: 1 | 2;
  limits?: Partial<SearchLimits>;
  /** 윗세대를 넓게 검증(쌍 상한 없음 + 현조 배치 확장) */
  expandedFoundations?: boolean;
  objective?: SearchObjective | null;
  shouldStop?: () => boolean;
}

export interface SkillPlacement {
  id: string;
  name: string;
  slot: number;
  /** 직계 부모: 육성 시작 계승 힌트 대상 / 조부모: 확률 계승 */
  delivery: 'parent' | 'grandparent';
}

export interface Alternative {
  /** #0~#6 후보 키(실제 개체 아래 칸은 '') */
  slots: string[];
  plan: LineagePlan;
  score: AffinityBreakdown;
  objective: ObjectiveScore | null;
  skillPlacements: SkillPlacement[];
  rentalStages: RentalStage[];
  /** 최종 주자 의상 미보유 */
  runnerUnowned: boolean;
}

export interface SearchScope {
  ownedPool: number;
  parentPool: number;
  combinations: number;
  beam: number;
  lineageLimit: number;
}

export interface SearchOutcome {
  alternatives: Alternative[];
  interrupted: boolean;
  error: LineageFailure | null;
  scope?: SearchScope;
}

/** 대안 정렬: 목적 함수 → 상성 → 키 */
export const altScore = (a: Alternative) => a.objective?.total ?? a.score.base;
export const compareAlternatives = (a: Alternative, b: Alternative) =>
  altScore(b) - altScore(a) ||
  b.score.base - a.score.base ||
  a.slots.join().localeCompare(b.slots.join());
