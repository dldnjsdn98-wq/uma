/** 화면 조각들이 함께 쓰는 값(페이지가 한 번 계산해 내려 준다) */
import type { CardView } from '@uma/data';
import type { AffinityIndex } from '@uma/domain/affinity';
import {
  nodeAt,
  type EvaluateContext,
  type IndividualSource,
  type TreeEvaluation,
} from '@uma/domain/lineage';
import type { PlannerData } from './data.ts';
import type { ResolvedInputs } from './model.ts';
import type { WorkerInput } from './search.ts';
import type { PlannerState } from './store.ts';

export interface PlannerCtx {
  data: PlannerData;
  state: PlannerState;
  inputs: ResolvedInputs;
  /** 고를 수 있는 카드(출시분, 설정에 따라 미출시 포함) */
  cards: readonly CardView[];
  card: (id: string) => CardView | undefined;
  isOwned: (id: string) => boolean;
  individuals: readonly IndividualSource[];
  individual: (id: string) => IndividualSource | undefined;
  /** 자동 설계에 보낼 실제 개체. 거르지 않으면 `individuals` 그대로다 */
  candidates: readonly IndividualSource[];
  /** '계승 전용 개체만'을 켰는지 */
  inheritOnlyFilter: boolean;
  /** 인자 평가에서 계승 전용으로 표시한 개체인지(B12). 표시일 뿐이라 계산에 넣지 않는다 */
  isInheritOnly: (id: string) => boolean;
  affinity: AffinityIndex;
  evalCtx: EvaluateContext;
  evaluation: TreeEvaluation;
  /** 지금 화면에 보이는 초안(탐색 중이면 미리 보기) */
  draft: PlannerState['draft'];
  /** 편집·탐색 기준 초안(저장 초안 + 비어 있는 #0에 주자) */
  editDraft: PlannerState['draft'];
  previewing: boolean;
  /** Worker 데이터(고를 수 있는 카드 + 상성) */
  worker: WorkerInput;
}

/** 초안의 칸 → 캐릭터(빈칸은 null). 상성 계산용 */
export const characterAt = (ctx: PlannerCtx, draft: PlannerState['draft']) => (i: number) => {
  const cardId = nodeAt(draft, i)?.cardId;
  return cardId ? (ctx.card(cardId)?.characterId ?? null) : null;
};
