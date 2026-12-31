/**
 * 목표 지우기와 되돌리기(순수). 저장은 actions.ts.
 * 되돌리기 정보는 저장하지 않는다(앱을 다시 켜면 되돌릴 수 없다).
 */
import type { Goal } from '@uma/schema/goal';
import type { GoalState } from './store.ts';

/** 이번 실행에서 지운 기록. 잇달아 지운 목표를 어떤 순서로 되돌려도 자리를 찾게 한다 */
export interface RemovalLog {
  /** 지운 목표까지 든 원래 순서 */
  order: readonly string[];
  /** 사용자가 쓰던 목표를 지워 앱이 대신 고른 목표(null = 남은 목표 없음). undefined = 그런 적 없음 */
  fallback: string | null | undefined;
  /** 그때 사용자가 쓰던 목표 */
  chosen: string | null;
}

export const emptyLog: RemovalLog = { order: [], fallback: undefined, chosen: null };

export interface Removed {
  goals: readonly Goal[];
  /** 지운 것 중 쓰던 목표 */
  activeId: string | null;
}

export function removeGoals(
  state: GoalState,
  ids: ReadonlySet<string>,
  log: RemovalLog,
): { state: GoalState; removed: Removed; log: RemovalLog } {
  const goals = state.goals.filter((g) => !ids.has(g.id));
  const lost = state.goals.some((g) => g.id === state.activeId && ids.has(g.id));
  const activeId = lost ? (goals[0]?.id ?? null) : state.activeId;
  // 새 목표는 늘 끝에 붙으므로, 기록에 없는 것은 끝에 더하면 원래 순서가 된다
  const known = new Set(log.order);
  return {
    state: { activeId, goals },
    removed: {
      goals: state.goals.filter((g) => ids.has(g.id)),
      activeId: lost ? state.activeId : null,
    },
    log: {
      order: [...log.order, ...state.goals.map((g) => g.id).filter((id) => !known.has(id))],
      fallback: lost ? activeId : log.fallback,
      // 대신 고른 목표를 또 지운 것이면 사용자가 쓰던 목표는 그대로다
      chosen: lost && state.activeId !== log.fallback ? state.activeId : log.chosen,
    },
  };
}

/**
 * 지운 목표를 원래 자리에 넣는다. 그 사이 만들거나 고친 목표는 그대로 둔다.
 * - 쓰던 목표였으면 다시 쓴다. 그 사이 사용자가 다른 목표를 골랐거나 만들었으면 그 선택을 둔다.
 * - 개수 상한은 보지 않는다: 되돌리려고 다른 목표를 지우지 않는다.
 */
export function restoreGoals(
  state: GoalState,
  removed: Removed,
  log: RemovalLog,
): { state: GoalState; log: RemovalLog } {
  const goals = [...state.goals];
  const at = new Map(log.order.map((id, i) => [id, i]));
  for (const goal of removed.goals) {
    if (goals.some((g) => g.id === goal.id)) continue;
    const mine = at.get(goal.id) ?? Infinity;
    // 원래 뒤에 있던 목표나 그 뒤에 새로 만든 목표 앞
    const next = goals.findIndex((g) => (at.get(g.id) ?? Infinity) > mine);
    goals.splice(next < 0 ? goals.length : next, 0, goal);
  }
  // 모두 지운 뒤 쓰지 않던 목표만 돌아와도 쓰는 목표는 있어야 한다
  const back = removed.activeId ?? (state.activeId === null ? (goals[0]?.id ?? null) : null);
  if (back === null || state.activeId !== log.fallback) {
    // 사용자가 쓰던 목표가 돌아왔으면 대신 고른 목표는 끝난 일이다. 남겨 두면 나중에 사용자가 그 목표를
    // 직접 골라 지웠다 되돌릴 때 예전에 쓰던 목표로 바뀐다(D450)
    const done = removed.goals.some((g) => g.id === log.chosen);
    return { state: { ...state, goals }, log: done ? { ...log, fallback: undefined } : log };
  }
  // 사용자가 쓰던 목표가 이번에 돌아왔으면 그것, 아니면 지울 때 앱이 골라 둔 목표
  const activeId = goals.some((g) => g.id === log.chosen) ? log.chosen : back;
  return {
    state: { activeId, goals },
    log: { ...log, fallback: activeId === log.chosen ? undefined : activeId },
  };
}
