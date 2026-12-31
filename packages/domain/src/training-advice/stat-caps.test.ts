/** 스탯의 상한(T31 H3): 상한까지 남은 만큼만 오르는 것으로 훈련을 견준다 */
import { describe, expect, it } from 'vitest';
import type { TrainingPartner } from '@uma/schema/capture';
import { replay, type StatName } from '../training/index.ts';
import {
  compareTrainings,
  shortfalls,
  statRoom,
  trainingAdvice,
  type AdviceInput,
  type AdviceTurn,
  type TrainingMenuRead,
} from './index.ts';

const STATS: StatName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];
const friend: TrainingPartner = {
  type: 'speed',
  band: 'orange',
  bond: 85,
  hint: false,
  friendship: true,
};
const press = (selected: StatName, gains: number[], friends = 0): TrainingMenuRead => ({
  selected,
  gains,
  skillPt: 20,
  failRate: 0,
  partners: Array.from({ length: friends }, () => friend),
  friendshipButtons: STATS.map((s) => s === selected && friends > 0),
  hintButtons: STATS.map(() => false),
});
const input = (
  t: Partial<AdviceTurn>,
  menus: TrainingMenuRead[] = [],
  x: Partial<AdviceInput> = {},
): AdviceInput => ({
  state: replay([]),
  turn: {
    turn: 50,
    turnsLeft: 5,
    stats: [1190, 600, 900, 400, 500],
    skillPt: 500,
    mood: 'best',
    energy: 90,
    ...t,
  },
  scenarioId: null,
  trainee: 't',
  runnerCardId: 't',
  targetStats: { speed: 1400, stamina: 700, power: 1000, guts: null, wit: null },
  gradeOf: () => null,
  skills: null,
  tiers: null,
  events: null,
  menus,
  ...x,
});
const CAPS = [1200, 1200, 1200, 1200, 1200];
const speed = press('speed', [40, 0, 15, 0, 0]);
const stamina = press('stamina', [0, 30, 0, 5, 0]);
const picked = (i: AdviceInput) => {
  const { pick } = trainingAdvice(i);
  return pick?.kind === 'training' ? pick.facts : null;
};

describe('모자란 스탯', () => {
  it('목표가 상한보다 높으면 상한까지만 모자라고, 찬 스탯은 빠진다', () => {
    const gaps = (t: Partial<AdviceTurn>) =>
      shortfalls(input(t))!.map((g) => [g.stat, g.gap, g.cap]);
    expect(gaps({})).toEqual([
      ['speed', 210, undefined],
      ['stamina', 100, undefined],
      ['power', 100, undefined],
    ]);
    expect(gaps({ statCaps: CAPS })).toEqual([
      ['stamina', 100, undefined],
      ['power', 100, undefined],
      ['speed', 10, 1200],
    ]);
    expect(gaps({ statCaps: CAPS, stats: [1200, 600, 900, 400, 500] })[0]![0]).toBe('stamina');
    expect(gaps({ statCaps: CAPS, stats: [1200, 600, 900, 400, 500] })).toHaveLength(2);
  });
  it('모르는 칸과 스탯보다 작게 읽힌 상한은 없는 것과 같다', () => {
    const none = shortfalls(input({}));
    for (const statCaps of [[null, null, null, null, null], [185, null, null, null, null], []])
      expect(shortfalls(input({ statCaps }))).toEqual(none);
    expect(statRoom({ stats: [1190, null, 900], statCaps: [1200, 1200, null] })).toEqual([
      10,
      null,
      null,
    ]);
  });
});

describe('훈련 견주기', () => {
  it('상한에 닿으면 덜 오르는 만큼만 세어 다른 훈련이 앞선다', () => {
    expect(picked(input({}, [speed, stamina]))).toMatchObject({ stat: 'speed', fill: 55 });
    expect(picked(input({ statCaps: CAPS }, [speed, stamina]))).toMatchObject({
      stat: 'stamina',
      fill: 30,
    });
  });
  it('찬 스탯의 훈련도 우정이 있으면 빼지 않는다', () => {
    const i = input({ statCaps: CAPS }, [press('speed', [40, 0, 15, 0, 0], 2), stamina]);
    expect(picked(i)).toMatchObject({ stat: 'speed', friends: 2, fill: 25, overCap: 30 });
  });
  it('우정 1명과 견주는 스탯의 합도 상한까지만 센다(무인도)', () => {
    const menus = [press('speed', [60, 0, 0, 0, 0], 1), press('stamina', [0, 45, 0, 0, 0])];
    const at = (t: Partial<AdviceTurn>) =>
      trainingAdvice(input(t, menus, { scenarioId: 'mujinto', targetStats: null })).pick;
    expect(at({})).toMatchObject({ facts: { stat: 'speed' } });
    expect(at({ statCaps: CAPS })).toMatchObject({
      facts: { stat: 'stamina' },
      over: { stat: 'speed', by: 35 },
    });
  });
  it('모든 면에서 앞선다는 말은 적힌 수와 상한까지 센 수에서 모두 앞설 때만 한다', () => {
    const best = (t: Partial<AdviceTurn>) => {
      const menus = [speed, press('stamina', [0, 30, 0, 0, 0])];
      const { pick } = trainingAdvice(input(t, menus));
      return pick?.kind === 'training' && [pick.facts.stat, pick.best];
    };
    expect(best({})).toEqual(['speed', true]);
    expect(best({ statCaps: CAPS })).toEqual(['stamina', false]);
  });
  it('상한을 모르거나 넉넉하면 추천이 글자까지 같다', () => {
    const plan = (t: Partial<AdviceTurn>) => trainingAdvice(input(t, [speed, stamina]));
    for (const statCaps of [
      undefined,
      [null, null, null, null, null],
      [1850, 1850, 1850, 1850, 1850],
    ])
      expect(plan(statCaps ? { statCaps } : {})).toEqual(plan({}));
  });
});

describe('비교 표', () => {
  const table = (t: Partial<AdviceTurn>) => {
    const i = input(t, [speed, stamina]);
    return compareTrainings(
      i.menus!,
      shortfalls(i),
      { gains: [50, 0, 0, 0, 0], skillPt: 10 },
      statRoom(i.turn),
    )!;
  };
  it('적힌 수는 그대로 두고, 다 오르지 않는 칸만 표시한다', () => {
    const { rows, most, special } = table({ statCaps: CAPS });
    expect(rows[0]).toMatchObject({
      gains: [40, 0, 15, 0, 0],
      fill: 25,
      capped: [true, false, false, false, false],
    });
    expect(rows[1]).not.toHaveProperty('capped');
    expect(special).toMatchObject({
      gains: [50, 0, 0, 0, 0],
      fill: 10,
      capped: [true, false, false, false, false],
    });
    expect(most).toEqual(['stamina']);
  });
  it('상한을 모르면 표시가 없다', () => {
    const { rows, most } = table({});
    expect(rows.some((r) => 'capped' in r)).toBe(false);
    expect(most).toEqual(['speed']);
  });
});
