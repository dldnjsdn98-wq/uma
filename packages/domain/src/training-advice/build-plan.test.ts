/** 무인도의 건설 계획(B11): 평가회 턴의 마지막 기회, 이미 채운 계획, 계획을 골랐는지 */
import { describe, expect, it } from 'vitest';
import type { IslandMain, TrainingIsland } from '@uma/schema/capture';
import { replay, type StatName } from '../training/index.ts';
import {
  buildPlanChosen,
  islandLeft,
  scenarioPlan,
  trainingAdvice,
  type AdviceGroup,
  type AdviceInput,
  type AdviceTurn,
  type TrainingMenuRead,
} from './index.ts';

const STATS: StatName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];
const EVALS = [24, 36, 48, 60];
const menu = (
  selected: StatName,
  island: Partial<TrainingIsland>,
  x: Partial<TrainingMenuRead> = {},
): TrainingMenuRead => ({
  selected,
  gains: STATS.map((s) => (s === selected ? 10 : 0)),
  skillPt: 5,
  failRate: 0,
  partners: [],
  friendshipButtons: STATS.map(() => false),
  hintButtons: STATS.map(() => false),
  island: { gain: 90, left: 0, goal: 'plan', done: false, evalTurns: null, ...island },
  ...x,
});
const main = (x: Partial<IslandMain> = {}): IslandMain => ({
  left: 80,
  goal: 'plan',
  done: false,
  raceGain: null,
  ...x,
});
const advise = (
  menus: TrainingMenuRead[],
  t: Partial<AdviceTurn> = {},
  x: Partial<AdviceInput> = {},
  ...off: AdviceGroup[]
) =>
  trainingAdvice(
    {
      state: replay([]),
      turn: { turn: 24, turnsLeft: 5, stats: [], skillPt: 0, mood: 'good', energy: 90, ...t },
      scenarioId: 'mujinto',
      trainee: 't',
      runnerCardId: null,
      targetStats: null,
      gradeOf: () => null,
      skills: null,
      tiers: null,
      events: null,
      menus,
      ...x,
    },
    new Set(off),
  );
const picked = (p: ReturnType<typeof advise>) =>
  p.pick?.kind === 'training' ? [p.pick.facts.stat, p.pick.facts.plan] : (p.pick?.kind ?? null);
/** 추천과 대안 가운데 '계획을 채울 마지막 기회'라고 한 훈련 */
const filling = ({ pick, alt }: ReturnType<typeof advise>) =>
  [pick, alt].flatMap((c) =>
    c?.kind === 'training' && c.facts.plan != null ? [[c.facts.stat, c.facts.plan]] : [],
  );
const noted = (p: ReturnType<typeof advise>) => p.notes.some((n) => n.kind === 'island-plan');

// 지능이 계획을 채우고, 스피드는 못 채운다
const FILLS = [menu('speed', { gain: 60, left: 20 }), menu('wit', { gain: 90, left: 0 })];

describe('평가회 턴', () => {
  it.each(EVALS)('%i턴: 남은 턴이 안 보여도 계획을 채울 마지막 훈련이 추천이다', (turn) => {
    expect(picked(advise(FILLS, { turn }))).toEqual(['wit', 0]);
  });
  it('0턴으로 읽혀도 같다', () => {
    const zero = FILLS.map((r) => ({ ...r, island: { ...r.island!, evalTurns: 0 } }));
    expect(picked(advise(zero))).toEqual(['wit', 0]);
  });
  it('이번 턴에 못 채우면 마감을 말하지 않는다', () => {
    const p = advise([menu('speed', { gain: 60, left: 20 })]);
    expect(noted(p)).toBe(false);
    const ticket = advise([menu('speed', { gain: 60, left: 0, goal: 'ticket' })]);
    expect(noted(ticket)).toBe(false);
  });
  it('다른 턴은 그대로다: 남은 턴을 못 읽었으면 모른다', () => {
    for (const turn of [20, 23, 25, 47, 61]) {
      const p = advise(FILLS, { turn });
      expect(picked(p)).not.toEqual(['wit', 0]);
      expect(noted(p)).toBe(false);
    }
  });
  it('인자작도 같고, 시나리오 추천을 끄거나 무인도의 값이 없으면 말하지 않는다', () => {
    expect(picked(advise(FILLS, {}, { factorRun: true }))).toEqual(['wit', 0]);
    expect(picked(advise(FILLS, {}, {}, 'scenario'))).not.toEqual(['wit', 0]);
    const other = FILLS.map(({ island: _, ...r }) => r);
    for (const scenarioId of ['ura', 'mecha', null])
      expect(picked(advise(other, {}, { scenarioId }))).not.toEqual(['wit', 0]);
  });
});

describe('마감을 말하지 않는 때', () => {
  const near = FILLS.map((r) => ({ ...r, island: { ...r.island!, evalTurns: 1 } }));
  it('무인도가 아니면 남아 있는 무인도의 값을 쓰지 않는다', () => {
    for (const scenarioId of ['ura', 'mecha', null])
      for (const [turn, menus] of [
        [24, FILLS],
        [23, near],
      ] as const) {
        const p = advise(menus, { turn }, { scenarioId });
        expect(filling(p)).toEqual([]);
        expect(noted(p)).toBe(false);
      }
    expect(filling(advise(FILLS))).toEqual([['wit', 0]]);
    expect(filling(advise(near, { turn: 23 }))).toEqual([['wit', 1]]);
  });
  it('실전(레이스만 할 수 있는 날)에는 채울 훈련을 할 수 없다', () => {
    for (const [turn, menus] of [...EVALS.map((t) => [t, FILLS] as const), [23, near] as const]) {
      const p = advise(menus, { turn, turnsLeft: 0 });
      expect(filling(p)).toEqual([]);
      expect(noted(p)).toBe(false);
    }
  });
});

describe('이미 채운 계획', () => {
  const late = [menu('speed', { gain: 60, left: 20, evalTurns: 1 })];
  it('메인에서 계획 달성을 읽었으면 마감을 알리지 않는다', () => {
    const at = (islandMain?: IslandMain) =>
      noted(advise(late, { turn: 23, ...(islandMain ? { islandMain } : {}) }));
    expect(at()).toBe(true);
    expect(at(main())).toBe(true);
    expect(at(main({ left: null, goal: null, done: true }))).toBe(false);
  });
  it('메인에서만 달성을 읽었어도 터커에게 책을 권하지 않는다', () => {
    const unread = menu(
      'speed',
      { gain: 60, left: null, goal: null, done: null, evalTurns: 2 },
      { islandSpecial: { state: 'none', friends: null, hint: null } },
    );
    const tucker = (islandMain?: IslandMain) => {
      const t = { turn: 34, energy: 25, ...(islandMain ? { islandMain } : {}) };
      const { pick, alt } = advise([unread], t, { races: [] });
      return [pick, alt].flatMap((a) => (a?.kind === 'outing' ? [a.tucker ?? null] : []));
    };
    expect(tucker()).toEqual(['book']);
    expect(tucker(main())).toEqual(['book']);
    expect(tucker(main({ left: null, goal: null, done: true }))).toEqual([null]);
  });
  it('메인에서만 달성을 읽었어도 다음 특훈권을 기다리거나 버려진다고 하지 않는다', () => {
    const DONE = main({ left: null, goal: null, done: true });
    // 이번 훈련으로 완성에 닿고 우정 서포트가 한 명이라 외출로 기다릴 만하다
    const near = (left: number) =>
      menu(
        'speed',
        { gain: 80, left, goal: 'plan', done: null, evalTurns: 6 },
        {
          partners: [{ type: 'speed', bond: 90, band: 'orange', hint: false, friendship: true }],
          friendshipButtons: STATS.map((s) => s === 'speed'),
          islandSpecial: { state: 'ready', friends: 1, hint: false },
        },
      );
    const at = (left: number, t: Partial<AdviceTurn>) => {
      const { pick, alt } = advise([near(left)], { turn: 30, ...t }, { races: [] });
      return [pick, alt].map((c) =>
        c?.kind === 'training'
          ? { kind: c.kind, ticket: c.ticket ?? null }
          : c && { kind: c.kind, why: 'why' in c ? c.why : null },
      );
    };
    const save = { kind: 'outing', why: 'save' };
    expect(at(0, {})).toContainEqual(save);
    expect(at(0, { islandMain: DONE })).toEqual([{ kind: 'training', ticket: null }, null]);
    // 다음 턴의 목표 레이스로 닿을 때도 같다
    const race = { turnsLeft: 1, goal: { text: '재팬컵에 출전', status: null, fansLeft: null } };
    expect(at(20, race)).toContainEqual({ kind: 'special', why: 'expiring' });
    expect(at(20, { ...race, islandMain: DONE })).toEqual([
      { kind: 'training', ticket: null },
      null,
    ]);
  });
});

describe('새 계획을 골랐는지', () => {
  const none = { left: null, goal: null, done: false };
  const at = (turn: number, islandMain?: IslandMain, menus: TrainingMenuRead[] = []) =>
    buildPlanChosen({ turn, ...(islandMain ? { islandMain } : {}) }, menus);
  it('평가회 턴에 보이는 것은 지난 계획이다', () => {
    for (const turn of [12, ...EVALS]) {
      expect(at(turn, main())).toBe(false);
      expect(at(turn, main({ left: null, goal: null, done: true }))).toBe(false);
    }
  });
  it('그다음 턴에 발전 Pt가 보이면 이미 골랐다', () => {
    for (const turn of [3, 13, 25, 37, 49]) {
      expect(at(turn, main({ goal: 'ticket' }))).toBe(true);
      expect(at(turn, undefined, [menu('speed', { goal: 'ticket', left: 110 })])).toBe(true);
    }
  });
  it('메뉴의 상승량이나 평가회까지 남은 턴만 읽었어도 골랐다. 평가회 턴에는 지난 계획이다', () => {
    const only = (x: Partial<TrainingIsland>) => [
      menu('speed', { gain: null, left: null, goal: null, done: null, evalTurns: null, ...x }),
    ];
    for (const x of [{ gain: 65, evalTurns: 11 }, { gain: 65 }, { evalTurns: 11 }]) {
      for (const turn of [13, 25, 37, 49]) expect(at(turn, undefined, only(x))).toBe(true);
      for (const turn of [12, ...EVALS]) expect(at(turn, undefined, only(x))).toBe(false);
    }
    // 0턴은 지난 계획의 평가회다
    expect(at(25, undefined, only({ evalTurns: 0 }))).toBe(false);
    expect(at(25, undefined, only({}))).toBe(false);
  });
  it('읽은 것이 없으면 모른다', () => {
    expect(at(13)).toBe(false);
    expect(at(13, main(none))).toBe(false);
    expect(at(13, undefined, [menu('speed', { ...none, gain: null })])).toBe(false);
    expect(buildPlanChosen(null, [])).toBe(false);
  });
});

describe('화면에 보일 값', () => {
  it('메인의 달성과 평가회 턴을 함께 본다. 누른 훈련이 없으면 없다', () => {
    const done = main({ left: null, goal: null, done: true });
    expect(scenarioPlan(FILLS, { turn: 24 })).toMatchObject({ done: false, evalTurns: 0 });
    expect(scenarioPlan(FILLS, { turn: 24, islandMain: done })).toMatchObject({ done: true });
    expect(scenarioPlan(FILLS, { turn: 23 })).toMatchObject({ evalTurns: null });
    expect(scenarioPlan([], { turn: 24, islandMain: done })).toBeNull();
  });
  it('턴을 주지 않으면 읽은 그대로다(AI에게 묻기가 쓴다)', () => {
    expect(scenarioPlan(FILLS)).toMatchObject({ done: false, evalTurns: null });
  });
  it('지금 남은 양은 훈련마다 셈이 같을 때만 안다', () => {
    const gains = (...list: [number | null, number | null, ('ticket' | 'plan' | null)?][]) =>
      list.map(([gain, left, goal = 'plan'], k) => ({ stat: STATS[k]!, gain, left, goal }));
    expect(islandLeft(gains([60, 56], [75, 41]))).toEqual({ pt: 116, goal: 'plan' });
    expect(islandLeft(gains([60, 56], [120, 0]))).toEqual({ pt: 116, goal: 'plan' });
    for (const list of [
      gains([60, 56], [75, 40]), // 셈이 다름: 하나를 잘못 읽었다
      gains([60, 56], [100, 0]), // 100으로는 116을 못 채운다
      gains([60, 0], [75, 0]), // 얼마나 넘는지 모름
      gains([60, 56], [null, 41]),
      gains([60, 56], [75, null]),
      gains([60, 56, 'ticket'], [75, 41]),
      gains([60, 56, null], [75, 41, null]),
      gains([60, 56]), // 하나면 줄일 것이 없다
    ])
      expect(islandLeft(list)).toBeNull();
  });
});
