import { describe, expect, it } from 'vitest';
import { comingPt, comingStat, energyAfter } from './fixed.ts';
import { shortfalls } from './rules.ts';

describe('정해진 이벤트로 앞으로 들어올 것', () => {
  it('이번 턴의 행동 뒤에 올 것까지 세고, 지난 것은 세지 않는다', () => {
    const at = (turn: number) => [comingStat('mujinto', turn, 1200), comingPt('mujinto', turn)];
    expect(at(1)).toEqual([160, 1370]);
    expect(at(24)).toEqual([150, 1310]);
    expect(at(25)).toEqual([135, 1190]);
    expect(at(60)).toEqual([90, 840]);
    expect(at(61)).toEqual([55, 540]);
    expect(at(75)).toEqual([55, 540]);
  });
  it('목표가 1200보다 높으면 절반으로 센다', () => {
    expect(comingStat('mujinto', 61, 1200)).toBe(55);
    expect(comingStat('mujinto', 61, 1201)).toBe(27);
    expect(comingStat('mujinto', 60, 1500)).toBe(17 + 27);
  });
  it('확인하지 못한 시나리오나 턴이면 0이다', () => {
    for (const id of ['uaf', 'onsen', null, undefined]) expect(comingPt(id, 30)).toBe(0);
    for (const turn of [0, -1, undefined]) expect(comingStat('mujinto', turn, 1000)).toBe(0);
    expect([comingPt('ura', 30), comingPt('grand-masters', 48)]).toEqual([80, 110]);
  });
  it('체력은 바로 그 턴의 것만이다', () => {
    expect([23, 24, 36, 48, 60, 61].map((t) => energyAfter('mujinto', t))).toEqual([
      0, 20, 25, 25, 30, 0,
    ]);
    expect(energyAfter('grand-masters', 24)).toBe(0);
  });
  it('모자란 스탯에서 뺀다. 들어올 것으로 채워지는 스탯은 모자라지 않다', () => {
    const stats = [1100, 1000, 1300, 900, 1000];
    const gaps = shortfalls({
      scenarioId: 'mujinto',
      turn: { turn: 61, stats } as never,
      targetStats: { speed: 1150, stamina: 1200, power: 1400, guts: null, wit: null },
      runnerCardId: 'a',
      trainee: 'a',
    });
    expect(gaps).toEqual([
      { stat: 'stamina', value: 1000, target: 1200, gap: 145, coming: 55 },
      { stat: 'power', value: 1300, target: 1400, gap: 73, coming: 27 },
    ]);
  });
});
