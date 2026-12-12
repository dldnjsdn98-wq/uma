/**
 * 가계도 기능이 공개하는 읽기 전용 값(다른 기능은 `@uma/feature-planner/selectors`만 import).
 * 지금 편집 중인 초안의 육성 단계(대상 + 부모 2명)만 공개한다. 탐색 결과·저장 슬롯은 공개하지 않는다.
 */
import { computed } from '@preact/signals';
import { persisted } from '@uma/runtime';
import { depthOf, parentsOf } from '@uma/domain/lineage';
import { plannerStore, type PlannerState } from './store.ts';

export interface PlannerTraining {
  /** 트리 칸 번호(0 = 최종 주자, 1·2 = 부모 …) */
  index: number;
  /** 세대(0 = 최종 주자) */
  depth: number;
  /** 육성 대상 카드 id */
  trainee: string;
  /** 부모 2명 카드 id(빈 칸 null) */
  parents: readonly [string | null, string | null];
}

const cardOf = (s: PlannerState, i: number): string | null => {
  const id = s.draft.find((n) => n.index === i)?.cardId;
  return id ? id : null;
};

/** 초안 → 육성 단계 목록(대상 카드가 있고 부모가 한 명이라도 있는 칸, 최종 주자부터). 순수 */
export function plannerTrainingsOf(s: PlannerState): PlannerTraining[] {
  const out: PlannerTraining[] = [];
  for (const n of [...s.draft].sort((a, b) => a.index - b.index)) {
    const trainee = cardOf(s, n.index) ?? (n.index === 0 ? s.settings.runnerId : null);
    if (!trainee) continue;
    const [a, b] = parentsOf(n.index);
    const parents = [cardOf(s, a), cardOf(s, b)] as const;
    if (!parents[0] && !parents[1]) continue;
    out.push({ index: n.index, depth: depthOf(n.index), trainee, parents });
  }
  return out;
}

const state = persisted(plannerStore);

/** 가계도 초안의 육성 단계(T15 육성 도우미가 "가계도에서 불러오기"에 쓴다). 저장소를 읽기 전에는 [] */
export const plannerTrainings = computed<readonly PlannerTraining[]>(() =>
  state.loaded.value ? plannerTrainingsOf(state.value.value) : [],
);
