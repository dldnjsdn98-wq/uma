import { describe, expect, it } from 'vitest';
import { createTurnReader, isDate, turnChanged } from './training-turn.ts';

/** [시기 글자, 남은 턴, '실전']을 차례로 읽었을 때의 턴 */
const read = (reads: readonly [string | null, number | null, boolean?][]) => {
  const next = createTurnReader();
  return reads.map(([date, left, raceDay = false]) => next(date, left, raceDay).turn);
};
const DEBUT = '주니어급 데뷔 이전';

describe('HUD에서 읽은 턴(D507)', () => {
  it('글자가 조금 달라도 뜻이 같으면 같은 턴이다', () => {
    expect(
      read([
        ['클래식급 7월 전반', 3],
        ['클래식금7월전반', 3],
        ['클래식급 7월 후반', 2],
        ['시니어급 7월 후반', 2],
      ]),
    ).toEqual([37, 37, 38, 62]);
  });

  it('파이널즈는 세 경기가 모두 다른 턴이고, 준결승과 Semi는 같은 턴이다', () => {
    expect(
      read([
        ['URA 파이널즈 예선', 1],
        ['URA 파이널즈 준결승', 1],
        ['URA Finals Semi', 1],
        ['URA 파이널즈 준결승', 1],
        ['URA 파이널즈 결승', 1],
      ]),
    ).toEqual([73, 74, 74, 74, 75]);
  });

  it('월을 잘못 읽었으면 전후반으로 가른다: 같으면 같은 턴, 다르면 다음 턴', () => {
    expect(
      read([
        ['주니어급 11월 전반', null],
        ['주니어급 14월 전반', null],
        ['주니어급 14월 후반', null],
        ['주니어급 14월 후반', null],
        ['주니어급 11월 후반', null],
      ]),
    ).toEqual([21, 21, 22, 22, 22]);
  });

  it('못 읽은 프레임은 앞과 같은 턴이다', () => {
    expect(
      read([
        [null, null],
        ['클래식급 7월 전반', 3],
        [null, 3],
        ['7월 반', null],
        ['클래식급 7월 전반', null],
      ]),
    ).toEqual([null, 37, 37, 37, 37]);
    expect([turnChanged(null, 37), turnChanged(37, null), turnChanged(37, 37)]).toEqual(
      Array(3).fill(false),
    );
    expect(turnChanged(37, 38)).toBe(true);
  });

  it('데뷔 전에는 남은 턴으로 가른다. 못 읽었거나 1~11이 아닌 수는 바뀐 것이 아니다', () => {
    expect(
      read([
        [DEBUT, 9],
        [DEBUT, null],
        [DEBUT, 44],
        [DEBUT, 0],
        [DEBUT, 12],
        [DEBUT, 9],
        [DEBUT, 8],
        [DEBUT, 1],
        [DEBUT, 0, true],
        ['주니어급 7월 전반', 8],
      ]),
    ).toEqual([3, 3, 3, 3, 3, 3, 4, 11, 12, 13]);
  });

  it('시기가 아닌 글자는 시기로 보지 않는다', () => {
    for (const text of ['', '목표까지 3턴', '클래식급 0월 전반', '주니어급 14월 후반', '7월 전반'])
      expect(isDate(text), text).toBe(false);
    for (const text of [DEBUT, 'URA 파이널즈 결승', 'Finals', '클래식급 7월 전반'])
      expect(isDate(text), text).toBe(true);
  });
});
