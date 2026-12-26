/**
 * 목표 store 쓰기(화면·intent·명령 팔레트가 같이 쓴다).
 */
import { IntentError } from '@uma/core';
import { persisted } from '@uma/runtime';
import { toast } from '@uma/ui';
import type { IntentPayload } from '@uma/schema';
import type { Goal } from '@uma/schema/goal';
import { defaultGoalName } from './auto-name.ts';
import { loadBase } from './data.ts';
import { m } from './messages.ts';
import {
  activate,
  addGoal,
  evictedGoals,
  MAX_GOALS,
  applySetActive,
  createGoal,
  findMatchingGoal,
  setSkillRequired,
  updateGoal,
  type NewGoal,
} from './model.ts';
import { emptyLog, removeGoals, restoreGoals, type RemovalLog, type Removed } from './removal.ts';
import { goalStore, type GoalState } from './store.ts';

export const goalState = persisted(goalStore);

/** 저장 실패 알림(저장 약속의 catch에 넘긴다) */
export const saveFailed = () => toast.error(m.saveFailed);

const now = () => new Date().toISOString();

export const setActive = (id: string) => goalState.update((s) => activate(s, id));

let removalLog = emptyLog;

/**
 * 목표와 지운 기록을 함께 바꾼다. 저장하지 못하면 둘 다 이전으로 되돌리고 오류를 낸다.
 * 저장을 기다리는 사이 이어서 지우거나 되돌려도 어긋나지 않게 기록도 목표처럼 바로 바꾼다.
 * step은 저장된 목표에서 다시 불릴 수 있다(다른 탭이 바꾼 목표를 지우지 않게, D285). 기록은 화면의 값으로 정한다.
 */
async function commit<R extends { state: GoalState; log: RemovalLog }>(
  step: (state: GoalState, log: RemovalLog) => R,
): Promise<R> {
  const prev = removalLog;
  const result = step(goalState.value.value, prev);
  removalLog = result.log;
  try {
    await goalState.update((s) => step(s, prev).state);
    return result;
  } catch (e) {
    if (removalLog === result.log) removalLog = prev;
    throw e;
  }
}

/** 지운 목표를 되돌린다. 저장하지 못하면 다시 누를 수 있게 알림을 새로 띄운다 */
async function undoDelete(removed: Removed): Promise<void> {
  try {
    await commit((s, log) => restoreGoals(s, removed, log));
  } catch {
    toast.error(m.saveFailed, {
      action: { label: m.undo, onClick: () => void undoDelete(removed) },
    });
  }
}

/** 고른 목표를 한 번에 지우고 [되돌리기]를 띄운다. 지운 묶음마다 알림이 따로 있다 */
export async function deleteGoals(ids: readonly string[]): Promise<void> {
  const picked = new Set(ids);
  let removed: Removed;
  try {
    // 다른 탭에서 고친 목표를 옛 내용으로 되돌리지 않게, 지우기 전에 저장된 목표를 읽는다
    await goalState.reload();
    ({ removed } = await commit((s, log) => removeGoals(s, picked, log)));
  } catch {
    saveFailed();
    return;
  }
  if (removed.goals.length === 0) return;
  toast.success(m.removed(removed.goals.map((g) => g.name)), {
    duration: 8000,
    action: { label: m.undo, onClick: () => void undoDelete(removed) },
  });
}

/**
 * 목표 개수 상한(MAX_GOALS)을 넘겨 가장 오래 안 고친 목표가 빠졌으면 알린다(조용히 지우지 않는다).
 */
async function withEvictionNotice(run: () => Promise<void>): Promise<void> {
  const before = goalState.value.value.goals;
  await run();
  const after = new Set(goalState.value.value.goals.map((g) => g.id));
  for (const g of evictedGoals(before, after))
    toast.show(m.evicted(g.name, MAX_GOALS), { tone: 'warning' });
}

export const saveNewGoal = (input: NewGoal) =>
  withEvictionNotice(() => goalState.update((s) => addGoal(s, createGoal(input, now()))));
export const editGoal = (id: string, patch: (g: Goal) => Goal) =>
  goalState.update((s) => updateGoal(s, id, patch, now()));

export const activeGoal = (s: GoalState): Goal | null =>
  s.goals.find((g) => g.id === s.activeId) ?? null;

/** intent goal.setActive 처리 */
export async function handleSetActive(payload: IntentPayload<'goal.setActive'>): Promise<void> {
  await goalState.reload();
  if ('goalId' in payload) {
    if (!goalState.value.value.goals.some((g) => g.id === payload.goalId))
      throw new IntentError(`없는 목표: ${payload.goalId}`, 'goal.setActive');
    await setActive(payload.goalId);
    return;
  }
  const pace = payload.pace ?? activeGoal(goalState.value.value)?.pace ?? '2';
  // 기존 목표로 전환할 때는 데이터를 읽지 않는다(기본 이름은 새 목표에만 필요)
  const reuse = findMatchingGoal(
    goalState.value.value,
    payload.race,
    payload.pace,
    payload.runnerCardId,
  );
  const name = payload.name ?? reuse?.name ?? defaultGoalName(await loadBase(), payload.race, pace);
  await withEvictionNotice(() =>
    goalState.update((s) => applySetActive(s, payload, { name, pace }, now())),
  );
}

/** intent goal.setSkillRequired 처리(SKL-03: 도감의 필수 체크가 목표의 필수를 바꾼다) */
export async function handleSetSkillRequired(
  payload: IntentPayload<'goal.setSkillRequired'>,
): Promise<void> {
  await goalState.reload();
  if (!goalState.value.value.goals.some((g) => g.id === payload.goalId))
    throw new IntentError(`없는 목표: ${payload.goalId}`, 'goal.setSkillRequired');
  await editGoal(payload.goalId, (g) => setSkillRequired(g, payload.skillId, payload.required));
}
