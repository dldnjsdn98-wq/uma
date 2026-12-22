/**
 * 목표 store 쓰기(화면·intent·명령 팔레트가 같이 쓴다).
 */
import { IntentError } from '@uma/core';
import { persisted } from '@uma/runtime';
import { toast } from '@uma/ui';
import type { IntentPayload } from '@uma/schema';
import type { Goal, GoalPace, GoalTarget } from '@uma/schema/goal';
import { loadBase, raceOf, trackName } from './data.ts';
import { m } from './messages.ts';
import {
  activate,
  addGoal,
  evictedGoals,
  MAX_GOALS,
  applySetActive,
  createGoal,
  findMatchingGoal,
  removeGoal,
  setSkillRequired,
  updateGoal,
} from './model.ts';
import { goalStore, type GoalState } from './store.ts';

export const goalState = persisted(goalStore);

/** 저장 실패 알림(저장 약속의 catch에 넘긴다) */
export const saveFailed = () => toast.error(m.saveFailed);

const now = () => new Date().toISOString();

export const setActive = (id: string) => goalState.update((s) => activate(s, id));
export const deleteGoal = (id: string) => goalState.update((s) => removeGoal(s, id));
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

export const saveNewGoal = (input: {
  name: string;
  target: GoalTarget;
  pace: GoalPace;
  runnerCardId?: string | null;
}) => withEvictionNotice(() => goalState.update((s) => addGoal(s, createGoal(input, now()))));
export const editGoal = (id: string, patch: (g: Goal) => Goal) =>
  goalState.update((s) => updateGoal(s, id, patch, now()));

export const activeGoal = (s: GoalState): Goal | null =>
  s.goals.find((g) => g.id === s.activeId) ?? null;

/** 대상의 기본 이름: 대회명 또는 "한신 2200m" */
export async function targetName(target: GoalTarget): Promise<string> {
  const b = await loadBase();
  if (target.kind === 'competition')
    return b.competitions.find((c) => c.id === target.competitionId)?.name ?? '대회';
  if (target.kind === 'race') {
    const race = raceOf(b, target);
    if (race) return race.nameKo;
    const c = b.courses.items.find((x) => x.courseKey === target.courseKey);
    return c ? `${trackName(b, c.trackId) ?? ''} ${c.length}m`.trim() : '레이스';
  }
  return `${trackName(b, target.trackId || null) ?? m.editor.kinds.custom} ${target.distance}m`;
}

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
  const name =
    payload.name ??
    reuse?.name ??
    m.editor.defaultName(await targetName(payload.race), m.paces[pace]);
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
