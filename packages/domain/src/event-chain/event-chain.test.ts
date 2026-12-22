import { describe, expect, it } from 'vitest';
import type { TrainingEvent } from '@uma/schema/data';
import { chainOrder, chainStep, circledNumber } from './index.ts';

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
