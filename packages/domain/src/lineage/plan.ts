/** 가계도 계획의 자료형: 후보(카드·실제 개체), 계획 노드, 세대별 검사 */
import type { AptitudeKey, RedFactor } from '../grades/index.ts';
import type { Locks } from './constraints.ts';
import type { RentalStage, TrainingStage } from './ownership.ts';
import type { LineageRace, Targets } from './targets.ts';
import type { LineageCard } from './tree.ts';

/** 실제 개체(인자 평가 FAC에 등록한, 육성을 마친 말) */
export interface IndividualSource {
  id: string;
  name: string;
  cardId: string;
  /** 그 개체 인자 목록의 적인자 전부(본인 + 부모 몫). 부모 칸에 둘 때 계승원 3명 몫으로 쓴다 */
  factors: readonly RedFactor[];
  /** 본인 적인자 추정(가장 별이 많은 적인자). 조부모 칸에 둘 때 쓴다 */
  own: RedFactor | null;
  /** 흰 인자·녹인자 스킬 id → 별 */
  skills: Readonly<Record<string, number>>;
}

/** 부모·조부모 칸 후보 */
export interface TopEntry {
  card: LineageCard;
  /** 매칭 키(카드 id 또는 'i:<개체 id>') */
  key: string;
  individual?: IndividualSource;
}

export interface PlanNode {
  index: number;
  depth: number;
  cardId: string;
  characterId: string;
  factor: RedFactor | null;
  skills: readonly string[];
  individualId?: string;
  instanceId?: string;
  seed?: boolean;
}

export type CheckPhase = 'final' | 'classic' | 'seed' | 'registered';
export interface NodeCheck {
  index: number;
  sources: number[];
  start: Record<AptitudeKey, number>;
  targets: Targets;
  passed: boolean;
  phase: CheckPhase;
}

export interface LineagePlan {
  nodes: PlanNode[];
  checks: NodeCheck[];
  output: AptitudeKey;
  race: LineageRace;
  selfBranch: 1 | 2;
  rentalStages: RentalStage[];
  stages: TrainingStage[];
  /** 등록된 완성 개체 칸(확정 대여·실제 개체) */
  registered: number[];
  /** 실제 개체 칸 아래라 그리지 않는 칸 */
  opaque: number[];
  rentalLocks: Locks;
}

/** 계승원 i가 육성 child에 주는 적인자(실제 개체는 child와의 거리에 따라 전부 또는 본인 몫) */
export function sourceFactors(
  entry: { factor: RedFactor | null; individual?: IndividualSource } | undefined,
  direct: boolean,
): RedFactor[] {
  if (!entry) return [];
  if (entry.individual)
    return direct
      ? [...entry.individual.factors]
      : entry.individual.own
        ? [entry.individual.own]
        : [];
  return entry.factor ? [entry.factor] : [];
}
