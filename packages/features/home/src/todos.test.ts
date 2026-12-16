import { describe, expect, it } from 'vitest';
import { nextTodos, parentsLeft, type TodoInput } from './todos.ts';

const known: TodoInput = {
  hasOwnership: true,
  hasGoal: true,
  deckStarted: true,
  planner: { steps: 3, parentsLeft: 0 },
  individuals: 5,
};

describe('홈: 다음 할 일', () => {
  it('처음 켜면 보유 → 인자 평가(목표는 위 현재 목표 줄이 맡는다)', () => {
    const fresh: TodoInput = {
      hasOwnership: false,
      hasGoal: false,
      deckStarted: false,
      planner: { steps: 0, parentsLeft: 0 },
      individuals: 0,
    };
    expect(nextTodos(fresh).map((t) => t.id)).toEqual(['collection', 'factors']);
  });

  it('목표가 있으면 덱·가계도를 권하고, 가계도가 있으면 남은 인자작 수를 알린다', () => {
    expect(
      nextTodos({ ...known, deckStarted: false, planner: { steps: 0, parentsLeft: 0 } }).map(
        (t) => t.label,
      ),
    ).toEqual(['본육성 덱 짜기', '가계도 짜기']);
    expect(nextTodos({ ...known, planner: { steps: 2, parentsLeft: 2 } })).toEqual([
      { id: 'breed', label: '인자작 2명 남음', to: '/planner' },
    ]);
  });

  it('다 했으면 비고, 아직 모르는 값(불러오는 중)은 할 일로 세지 않는다', () => {
    expect(nextTodos(known)).toEqual([]);
    expect(
      nextTodos({
        hasOwnership: null,
        hasGoal: true,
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
