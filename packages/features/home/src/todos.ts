import type { IconName } from '@uma/schema';
import { m } from './messages.ts';

/** 다음 할 일 판단에 쓰는 요약. 아직 모르는 값(불러오는 중)은 null */
export interface TodoInput {
  /** 보유를 하나라도 등록했는지 */
  hasOwnership: boolean | null;
  hasGoal: boolean | null;
  /** 목표 대회가 끝났는지(목표가 없거나 계산 중이면 null) */
  goalEnded: boolean | null;
  /** 본육성 덱에 카드가 한 장이라도 있는지 */
  deckStarted: boolean | null;
  /** 가계도 육성 단계 수와, 부모 칸 중 아직 인자 평가 개체를 잇지 않은 수 */
  planner: { steps: number; parentsLeft: number } | null;
  /** 인자 평가 개체 수 */
  individuals: number | null;
}

export interface Todo {
  id: 'goal' | 'collection' | 'deck' | 'breed' | 'factors';
  label: string;
  /** 이동할 경로(해시 주소의 # 뒤) */
  to: string;
}

/** 할 일 행 아이콘: 가는 화면의 메뉴 아이콘과 같게 */
export const TODO_ICON: Record<Todo['id'], IconName> = {
  goal: 'target',
  collection: 'cards',
  deck: 'deck',
  breed: 'tree',
  factors: 'star',
};

/**
 * 다음 할 일(최대 3개, 순서대로): 보유 → 본육성 덱 → 인자작 남은 수(가계도) → 인자 평가.
 * 목표 대회가 끝났으면 목표 바꾸기가 맨 앞이고, 끝난 목표에 맞춘 덱·인자작은 권하지 않는다.
 * 목표가 없을 때는 바로 위 '현재 목표' 줄과 상단 바가 이미 [목표 정하기]를 보이므로 여기에 넣지 않는다.
 * 아직 모르는 값은 건너뛴다(불러오는 중에 할 일이 튀지 않게). 순수 함수.
 */
export function nextTodos(i: TodoInput, max = 3): Todo[] {
  const out: Todo[] = [];
  // 끝났는지 아직 모르면(null) 덱·인자작을 권하지 않고 기다린다
  const goalActive = i.hasGoal && i.goalEnded === false;
  if (i.goalEnded) out.push({ id: 'goal', label: m.todo.goal, to: '/goal?new=1' });
  if (i.hasOwnership === false)
    out.push({ id: 'collection', label: m.todo.collection, to: '/collection' });
  if (goalActive && i.deckStarted === false)
    out.push({ id: 'deck', label: m.todo.deck, to: '/deck' });
  // 가계도 selector는 불러오는 중과 비어 있음을 가를 수 없어 "가계도 짜기"는 권하지 않는다(깜빡임 방지).
  // 가계도가 있을 때만 남은 인자작 수를 알린다.
  if (goalActive && i.planner && i.planner.parentsLeft > 0)
    out.push({ id: 'breed', label: m.todo.breed(i.planner.parentsLeft), to: '/planner' });
  if (i.individuals === 0) out.push({ id: 'factors', label: m.todo.factors, to: '/factors' });
  return out.slice(0, max);
}

/** 할 일을 다 정할 만큼 읽었는지. 아니면 비어 있어도 "다 마쳤다"고 하지 않는다. 순수 함수 */
export function todosReady(i: TodoInput): boolean {
  return (
    i.hasOwnership !== null &&
    i.hasGoal !== null &&
    (!i.hasGoal || i.goalEnded !== null) &&
    i.deckStarted !== null &&
    i.individuals !== null
  );
}

/** 가계도 육성 단계 → 아직 인자 평가 개체를 잇지 않은 부모 칸 수. 순수 */
export function parentsLeft(
  steps: readonly {
    parents: readonly [string | null, string | null];
    parentIndividuals: readonly [string | null, string | null];
  }[],
): number {
  let n = 0;
  for (const s of steps)
    for (const j of [0, 1] as const) if (s.parents[j] && !s.parentIndividuals[j]) n++;
  return n;
}
