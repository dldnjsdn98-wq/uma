import { describe, expect, it } from 'vitest';
import type { StatName } from '../training/index.ts';
import { compareTrainings, type StatGap, type TrainingMenuRead } from './index.ts';

const read = (
  selected: StatName,
  gains: (number | null)[],
  x: Partial<TrainingMenuRead> = {},
): TrainingMenuRead => ({ selected, gains, skillPt: 6, failRate: 0, ...x });
const short = (gaps: Partial<Record<StatName, number>>): StatGap[] =>
  Object.entries(gaps).map(([stat, gap]) => ({
    stat: stat as StatName,
    value: 0,
    target: gap,
    gap,
    coming: 0,
  }));

const speed = read('speed', [17, 0, 3, 0, 0], { failRate: 3 });
const guts = read('guts', [5, 0, 6, 18, 0], { failRate: 4 });
const fills = (c: ReturnType<typeof compareTrainings>) =>
  c!.rows.map((r) => (r.status === 'read' ? r.fill : r.status));

describe('훈련 비교', () => {
  it('두 개 이상 눌러 보기 전에는 견주지 않는다. 같은 훈련을 다시 누른 것은 하나다', () => {
    expect(compareTrainings([], null)).toBeNull();
    expect(compareTrainings([speed], null)).toBeNull();
    expect(compareTrainings([speed, read('speed', [18, 0, 3, 0, 0])], null)).toBeNull();
  });

  it('안 눌러 본 훈련은 추측하지 않고, 읽은 값은 그대로 둔다', () => {
    const c = compareTrainings([guts, speed], short({ speed: 1000, power: 1000, guts: 1000 }))!;
    expect(c.rows.map((r) => [r.stat, r.status])).toEqual([
      ['speed', 'read'],
      ['stamina', 'unseen'],
      ['power', 'unseen'],
      ['guts', 'read'],
      ['wit', 'unseen'],
    ]);
    expect(c.rows[3]).toMatchObject({ gains: [5, 0, 6, 18, 0], failRate: 4, fill: 29 });
    expect(c.most).toEqual(['guts']);
  });

  it('모자란 만큼까지만, 목표가 있는 스탯만 센다', () => {
    expect(fills(compareTrainings([speed, guts], short({ speed: 1000, guts: 2 })))).toEqual([
      17,
      'unseen',
      'unseen',
      7,
      'unseen',
    ]);
  });

  it('하나라도 못 읽은 훈련은 빼고 견준다', () => {
    for (const bad of [
      read('wit', [5, 0, null, 0, 99]),
      read('wit', [5, 0, 0, 0, 99], { failRate: null }),
      read('wit', [5, 0, 0, 0, 99], { skillPt: null }),
      read('wit', [99]),
    ]) {
      const c = compareTrainings([speed, guts, bad], short({ speed: 1000, wit: 1000 }))!;
      expect(c.rows[4]).toEqual({ stat: 'wit', status: 'unread' });
      expect(c.most).toEqual(['speed']);
    }
  });

  it('견줄 것이 하나뿐이거나 모두 같거나 목표를 쓸 수 없으면 가장 많다고 하지 않는다', () => {
    const wit = read('wit', [5, 0, 0, 0, null]);
    expect(compareTrainings([speed, wit], short({ speed: 1000 }))!.most).toEqual([]);
    expect(compareTrainings([speed, guts], [])!.most).toEqual([]);
    const c = compareTrainings([speed, guts], null)!;
    expect(c.most).toEqual([]);
    expect(fills(c)).toEqual([null, 'unseen', 'unseen', null, 'unseen']);
  });

  it('셋 가운데 둘이 같으면 둘 다', () => {
    const three = [speed, read('power', [0, 0, 20, 0, 0]), read('wit', [1, 0, 0, 0, 0])];
    expect(compareTrainings(three, short({ speed: 1000, power: 1000 }))!.most).toEqual([
      'speed',
      'power',
    ]);
  });
});
