/**
 * 가계도 탐색 Worker 계약(T09). 메인 스레드는 직렬화 가능한 요청만 보내고, Worker가 목적 함수·상성 인덱스를 만든다.
 * 데이터(카드·상성)는 Worker마다 한 번만 받는다: 요청에 dataVersion만 넣고, Worker가 'no-data'로 답하면
 * 클라이언트가 data를 붙여 다시 보낸다(Worker가 새로 만들어진 경우).
 */
import type { AffinityFile } from '@uma/schema/data';
import type { AptitudeKey } from '@uma/domain/grades';
import type {
  Draft,
  EditBase,
  IndividualSource,
  LineageCard,
  LineageRace,
  RentalRecord,
} from '@uma/domain/lineage';
import type {
  BatchEvent,
  ObjectiveWeights,
  PreciseOutcome,
  RequiredGroup,
  SearchLimits,
  SearchOutcome,
  TargetSkill,
} from '@uma/domain/lineage-search';

export interface PlannerData {
  cards: readonly LineageCard[];
  affinity: Pick<AffinityFile, 'items'>;
}

export interface PlannerRequest {
  runnerId: string;
  /** 보유 의상 id */
  owned: readonly string[];
  race: LineageRace;
  output: AptitudeKey;
  required: readonly RequiredGroup[];
  rental: RentalRecord | null;
  draft: Draft;
  individuals: readonly IndividualSource[];
  /** null = 상성만(현행과 같은 탐색) */
  objective: { weights: ObjectiveWeights; targets: readonly TargetSkill[] } | null;
  limits?: Partial<SearchLimits>;
}

interface WithData {
  dataVersion: string;
  data?: PlannerData;
}

export type SearchMode = 'fast' | 'precise';

export interface PlannerSearchArgs extends WithData {
  request: PlannerRequest;
  mode: SearchMode;
  budgetMs: number;
}
export type PlannerSearchResult = SearchOutcome | PreciseOutcome;

export interface PlannerBatchArgs extends WithData {
  request: Omit<PlannerRequest, 'runnerId' | 'draft'>;
  draft: Draft;
  index: number;
  cardIds: readonly string[];
  editBase: EditBase | null;
  budgetMs: number;
  candidateBudgetMs: number;
}

export type PlannerApi = {
  search(args: PlannerSearchArgs): Promise<PlannerSearchResult>;
  batch(args: PlannerBatchArgs): Promise<{ checked: number; total: number; complete: boolean }>;
};

/** 진행 메시지: search는 PreciseOutcome, batch는 BatchEvent */
export type PlannerProgress = PreciseOutcome | BatchEvent;
