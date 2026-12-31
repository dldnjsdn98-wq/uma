import { describe, expect, it } from 'vitest';
import type { TrainingEvent } from '@uma/schema/data';
import { chainOrder, chainStep, choiceResults, circledNumber } from './index.ts';

const event = (over: Partial<TrainingEvent> = {}, ends = false, label: string | null = null) =>
  ({
    id: 'e',
    nameKo: '이벤트',
    step: null,
    condition: null,
    jpRef: null,
    choices: [
      {
        index: 0,
        label,
        kind: 'none',
        outcomes: [{ when: null, raw: [], rewards: ends ? [{ type: 'chainEnd' }] : [] }],
      },
    ],
    ...over,
  }) as TrainingEvent;

describe('연속 이벤트의 순서(D80)', () => {
  it('단계는 자료의 step, 없으면 이름의 ①②③', () => {
    expect(circledNumber('취재② : 끝')).toBe(2);
    expect(circledNumber('취재')).toBeNull();
    expect(chainStep(event({ step: 3, nameKo: '취재①' }))).toBe(3);
    expect(chainStep(event({ nameKo: '취재①' }))).toBe(1);
  });
  it('단계 → 관문 0 → 외출이 이어져야 나오는 이벤트는 맨 뒤 → 나머지는 null', () => {
    expect(chainOrder(event({ step: 2 }, true))).toBe(2);
    expect(chainOrder(event({ nameKo: '취재②' }, true))).toBe(2);
    expect(chainOrder(event({}, true, '외출 가능 시'))).toBe(0);
    expect(chainOrder(event({ condition: ['라이트 헬로와 외출 가능 시 발생'] }))).toBe(Infinity);
    expect(chainOrder(event({}, false, '(외출 이벤트 모두 완료)'))).toBe(Infinity);
    expect(chainOrder(event({}, false, '(외출 이벤트 모두 완료하지 못함)'))).toBeNull();
    expect(chainOrder(event())).toBeNull();
  });
});

describe('선택지 결과의 구분: 하나만 받는 것과 더해 받는 것', () => {
  const pt = (value: number) => ({ type: 'skillPt', value }) as const;
  const split = (...o: [string | null, number][]) => {
    const outcomes = o.map(([when, v]) => ({ when, rewards: [pt(v)], raw: [] }));
    const show = (x: { when: string | null; rewards: readonly object[] }) =>
      [x.when, ...x.rewards.map((r) => (r as { value: number }).value)].join(' ');
    const { results, extras } = choiceResults({ outcomes });
    return [results.map(show), extras.map(show)];
  };
  it('이름 없는 결과는 늘 받고, 이름 있는 결과는 그 조건에서 더해 받는다', () => {
    expect(split([null, 3], ['정열 존 상태일 때', 5], ['정열 존 상태가 아닐 때', 1])).toEqual([
      [' 3'],
      ['정열 존 상태일 때 5', '정열 존 상태가 아닐 때 1'],
    ]);
  });
  it("'또는'은 바로 앞 결과 대신이다. 그 뒤의 조건은 어느 쪽에도 더해진다", () => {
    expect(split([null, 3], ['또는', 1], ['시나리오 링크 시', 2])).toEqual([
      [' 3', '또는 1'],
      ['시나리오 링크 시 2'],
    ]);
    expect(split([null, 3], ['정열 존 상태일 때', 5], ['또는', 6])).toEqual([
      [' 3'],
      ['정열 존 상태일 때 5', '정열 존 상태일 때 6'],
    ]);
  });
  it('이름 없는 결과가 없으면 하나만 받는다', () => {
    expect(split(['성공 시', 3], ['실패 시', 1])).toEqual([['성공 시 3', '실패 시 1'], []]);
  });
  it("레이스의 '공통'은 어느 결과에나 함께 받는다", () => {
    expect(split(['G1', 60], ['op', 45], ['공통', 1])).toEqual([['G1 60 1', 'op 45 1'], []]);
    expect(split(['공통', 1])).toEqual([[' 1'], []]);
    expect(split()).toEqual([[], []]);
  });
});
