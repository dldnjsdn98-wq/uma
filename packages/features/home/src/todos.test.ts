import { describe, expect, it } from 'vitest';
import { nextTodos, parentsLeft, todosReady, type TodoInput } from './todos.ts';

const known: TodoInput = {
  hasOwnership: true,
  hasGoal: true,
  goalEnded: false,
  deckStarted: true,
  planner: { steps: 3, parentsLeft: 0 },
  individuals: 5,
};

describe('홈: 다음 할 일', () => {
  it('처음 켜면 보유 → 인자 평가(목표는 위 현재 목표 줄이 맡는다)', () => {
    const fresh: TodoInput = {
      hasOwnership: false,
      hasGoal: false,
      goalEnded: null,
      deckStarted: false,
      planner: { steps: 0, parentsLeft: 0 },
      individuals: 0,
    };
    expect(nextTodos(fresh).map((t) => t.id)).toEqual(['collection', 'factors']);
  });

  it('목표가 있으면 덱을 권하고, 가계도가 있으면 남은 인자작 수를 알린다', () => {
    expect(
      nextTodos({ ...known, deckStarted: false, planner: { steps: 0, parentsLeft: 0 } }).map(
        (t) => t.label,
      ),
    ).toEqual(['본육성 덱 짜기']);
    expect(nextTodos({ ...known, planner: { steps: 2, parentsLeft: 2 } })).toEqual([
      { id: 'breed', label: '인자작 2명 남음', to: '/planner' },
    ]);
  });

  it('목표 대회가 끝났으면 목표 바꾸기가 맨 앞이고, 끝난 목표의 덱·인자작은 권하지 않는다', () => {
    const ended: TodoInput = {
      hasOwnership: false,
      hasGoal: true,
      goalEnded: true,
      deckStarted: false,
      planner: { steps: 2, parentsLeft: 2 },
      individuals: 0,
    };
    expect(nextTodos(ended).map((t) => t.id)).toEqual(['goal', 'collection', 'factors']);
    expect(nextTodos(ended)[0]).toEqual({
      id: 'goal',
      label: '다음 대회로 목표 바꾸기',
      to: '/goal?new=1',
    });
  });

  it('목표가 끝났는지 아직 모르면 덱·인자작을 권하지 않는다(떴다가 바뀌지 않게)', () => {
    expect(
      nextTodos({
        ...known,
        goalEnded: null,
        deckStarted: false,
        planner: { steps: 2, parentsLeft: 2 },
      }),
    ).toEqual([]);
  });

  it('모르는 값이 남아 있으면 다 마쳤다고 하지 않는다', () => {
    expect(todosReady(known)).toBe(true);
    expect(todosReady({ ...known, goalEnded: null })).toBe(false);
    expect(todosReady({ ...known, hasGoal: false, goalEnded: null })).toBe(true);
    for (const key of ['hasOwnership', 'deckStarted', 'individuals'] as const)
      expect(todosReady({ ...known, [key]: null })).toBe(false);
  });

  it('다 했으면 비고, 아직 모르는 값(불러오는 중)은 할 일로 세지 않는다', () => {
    expect(nextTodos(known)).toEqual([]);
    expect(
      nextTodos({
        hasOwnership: null,
        hasGoal: true,
        goalEnded: null,
        deckStarted: null,
        planner: null,
        individuals: null,
      }),
    ).toEqual([]);
  });

  it('남은 인자작: 카드를 넣었지만 인자 평가 개체를 잇지 않은 부모 칸 수', () => {
    expect(
      parentsLeft([
        { parents: ['a', 'b'], parentIndividuals: ['x', null] },
        { parents: ['c', null], parentIndividuals: [null, null] },
      ]),
    ).toBe(2);
  });
});
