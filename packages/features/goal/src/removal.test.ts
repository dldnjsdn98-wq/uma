import { describe, expect, it } from 'vitest';
import type { Goal } from '@uma/schema/goal';
import { activate, addGoal, createGoal, MAX_GOALS, updateGoal } from './model.ts';
import { emptyLog, removeGoals, restoreGoals, type Removed, type RemovalLog } from './removal.ts';
import type { GoalState } from './store.ts';

const NOW = '2026-12-24T00:00:00.000Z';
const goal = (id: string): Goal => ({
  ...createGoal(
    { name: id, pace: '2', target: { kind: 'competition', competitionId: 'cm39' } },
    NOW,
  ),
  id,
});
const make = (ids: string, activeId: string | null): GoalState => ({
  activeId,
  goals: [...ids].map(goal),
});
const ids = (s: GoalState) => s.goals.map((g) => g.id).join('');
const del = (s: GoalState, which: string, log = emptyLog) =>
  removeGoals(s, new Set([...which]), log);

const undo = (s: GoalState, r: { removed: Removed; log: RemovalLog }) =>
  restoreGoals(s, r.removed, r.log).state;

describe('목표 지우기와 되돌리기', () => {
  it('가운데 있던 쓰던 목표를 제자리와 쓰던 상태로 되돌린다', () => {
    const before = make('abc', 'b');
    const r = del(before, 'b');
    expect(r.state).toMatchObject({ activeId: 'a' });
    expect(ids(r.state)).toBe('ac');
    expect(undo(r.state, r)).toEqual(before);
  });

  it('쓰지 않던 목표는 쓰던 목표를 바꾸지 않는다', () => {
    const before = make('abc', 'b');
    const r = del(before, 'c');
    expect(r.state.activeId).toBe('b');
    expect(undo(r.state, r)).toEqual(before);
  });

  it('여러 개와 전부를 한 번에 되돌린다', () => {
    for (const which of ['ace', 'bd', 'abcde']) {
      const before = make('abcde', 'c');
      const r = del(before, which);
      expect(undo(r.state, r)).toEqual(before);
    }
    expect(del(make('ab', 'a'), 'ab').state).toEqual({ activeId: null, goals: [] });
  });

  it('그 사이 만들거나 고친 목표와 고른 목표는 그대로 둔다', () => {
    const r = del(make('abc', 'c'), 'c');
    let s = addGoal(r.state, goal('n'));
    s = updateGoal(s, 'a', (g) => ({ ...g, name: '고침' }), NOW);
    const back = undo(s, r);
    expect(ids(back)).toBe('abcn');
    expect(back.activeId).toBe('n');
    expect(back.goals[0]!.name).toBe('고침');
    // 다른 목표로 바꾼 경우
    expect(undo(activate(r.state, 'b'), r).activeId).toBe('b');
  });

  it('잇달아 지운 것은 어떤 순서로 되돌려도 제자리와 쓰던 목표로 돌아간다', () => {
    const before = make('xab', 'a');
    for (const [p, q] of ['ab', 'ba', 'xa', 'ax'] as const) {
      const one = del(before, p!);
      const two = del(one.state, q!, one.log);
      const start: { state: GoalState; log: RemovalLog } = two;
      for (const order of [
        [one, two],
        [two, one],
      ]) {
        const back = order.reduce((c, r) => restoreGoals(c.state, r!.removed, c.log), start);
        expect(ids(back.state)).toBe('xab');
        expect(back.state.activeId).toBe('a');
      }
    }
  });

  it('쓰지 않던 목표와 쓰던 목표를 이어 지우고 앞의 것만 되돌려도 쓰는 목표가 있다(D255)', () => {
    const before = make('ab', 'a');
    const one = del(before, 'b');
    const two = del(one.state, 'a', one.log);
    const back = restoreGoals(two.state, one.removed, two.log);
    expect(back.state.activeId).toBe('b');
    // 앱이 대신 고른 것이라, 원래 쓰던 목표를 되돌리면 그리로 돌아간다
    expect(restoreGoals(back.state, two.removed, back.log).state).toEqual(before);
  });

  it('다른 목표를 고른 뒤 되돌리면, 그다음에 지운 쓰던 목표도 쓰던 상태로 돌아온다(D450)', () => {
    // a를 지워 앱이 b를 골랐지만 사용자는 c를 골랐고, 그 뒤 a를 되돌렸다
    const one = del(make('abc', 'a'), 'a');
    expect(one.state.activeId).toBe('b');
    const back = restoreGoals(activate(one.state, 'c'), one.removed, one.log);
    expect(back.state.activeId).toBe('c');
    // 이번에는 사용자가 직접 고른 b를 지웠다가 되돌린다. 예전에 쓰던 a가 아니라 b로 돌아와야 한다
    const before = activate(back.state, 'b');
    const two = del(before, 'b', back.log);
    expect(undo(two.state, two)).toEqual(before);
  });

  it('두 번 되돌려도 겹치지 않는다', () => {
    const r = del(make('ab', 'a'), 'a');
    const once = undo(r.state, r);
    expect(undo(once, r)).toEqual(once);
  });

  it('목록이 가득 차도 되돌리며 다른 목표를 지우지 않는다', () => {
    const full: GoalState = {
      activeId: 'g0',
      goals: Array.from({ length: MAX_GOALS }, (_, i) => goal(`g${i}`)),
    };
    const r = removeGoals(full, new Set(['g3']), emptyLog);
    const back = undo(addGoal(r.state, goal('n')), r);
    expect(back.goals).toHaveLength(MAX_GOALS + 1);
    expect(back.goals[3]!.id).toBe('g3');
    expect(back.goals.at(-1)!.id).toBe('n');
  });
});
