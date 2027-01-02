import { describe, expect, it } from 'vitest';
import { createTurnCounter, periodOf } from './training-turn.ts';

/** [시기 글자, 남은 턴]을 차례로 읽었을 때의 턴 번호 */
const count = (reads: readonly [string | null, number | null][]) => {
  const next = createTurnCounter();
  return reads.map(([date, left]) => next(date, left));
};

describe('턴이 바뀌었는지(D507)', () => {
  it('시기가 바뀌면 센다. 글자가 조금 달라도 뜻이 같으면 같은 턴이다', () => {
    expect(
      count([
        ['클래식급 7월 전반', 3],
        ['클래식금7월전반', 3],
        ['클래식급 7월 후반', 2],
        ['시니어급 7월 후반', 2],
        ['파이널 시즌 예선', 1],
        ['파이널 시즌 준결승', 1],
        ['파이널 시즌 결승', 1],
      ]),
    ).toEqual([0, 0, 1, 2, 3, 4, 5]);
  });

  it('못 읽은 프레임은 앞과 같은 턴이다', () => {
    expect(
      count([
        [null, null],
        ['클래식급 7월 전반', 3],
        [null, 3],
        ['7월 반', null],
        ['클래식급 14월 전반', null],
        ['클래식급 7월 전반', null],
        ['클래식급 7월 후반', null],
      ]),
    ).toEqual([0, 0, 0, 0, 0, 0, 1]);
  });

  it('데뷔 전에는 남은 턴으로 센다. 남은 턴을 못 읽은 것은 바뀐 것이 아니다', () => {
    const debut = '주니어급 데뷔 이전';
    expect(
      count([
        [debut, 9],
        [debut, null],
        [debut, 9],
        [debut, null],
        [debut, 8],
        ['주니어급 7월 전반', 8],
      ]),
    ).toEqual([0, 0, 0, 0, 1, 2]);
  });

  it('시기가 아닌 글자는 null이다', () => {
    for (const text of ['', '목표까지 3턴', '클래식급 0월 전반', '7월 전반'])
      expect(periodOf(text), text).toBeNull();
    expect(periodOf('Final')).not.toBeNull();
  });
});
