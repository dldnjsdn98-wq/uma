/** 이어 나간 레이스(T25 4단계) */
import { describe, expect, it } from 'vitest';
import { replay, type StatName } from '../training/index.ts';
import {
  trainingAdvice,
  type AdviceInput,
  type AdviceTurn,
  type TrainingMenuRead,
} from './index.ts';

const STATS: StatName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];
type Races = NonNullable<AdviceInput['races']>;
const at = (id: string, ...turns: number[]) => ({
  id,
  nameKo: id,
  grade: 'G1',
  terrain: 'turf',
  distance: 1600,
  schedule: turns.map((t) => ({
    year: Math.floor((t - 1) / 24) + 1,
    month: Math.floor(((t - 1) % 24) / 2) + 1,
    half: ((t - 1) % 2) + 1,
  })),
});
const weak: TrainingMenuRead = {
  selected: 'speed',
  gains: [10, 0, 0, 0, 0],
  skillPt: 5,
  failRate: 0,
  partners: [],
  friendshipButtons: STATS.map(() => false),
  hintButtons: STATS.map(() => false),
};
/** 우정 서포트 1명의 훈련 */
const hot: TrainingMenuRead = {
  ...weak,
  partners: [{ type: 'speed', bond: 90, band: 'orange', hint: false, friendship: true }],
  friendshipButtons: STATS.map((s) => s === 'speed'),
};
const plan = (
  racesInRow: number | null | undefined,
  t: Partial<AdviceTurn> = {},
  x: Partial<AdviceInput> = {},
) =>
  trainingAdvice({
    state: replay([]),
    turn: {
      turn: 20,
      turnsLeft: 5,
      stats: [300, 300, 300, 300, 300],
      skillPt: 0,
      mood: 'good',
      energy: 90,
      ...t,
    },
    scenarioId: 'mujinto',
    trainee: 't',
    runnerCardId: null,
    targetStats: null,
    gradeOf: () => null,
    skills: null,
    tiers: null,
    events: null,
    menus: [weak],
    races: [at('경주', 20, 24, 48)] as unknown as Races,
    aptitudes: { turf: 7, dirt: 1, short: 5, mile: 7, middle: 6, long: 1 },
    ...(racesInRow === undefined ? {} : { racesInRow }),
    ...x,
  });
const kinds = (...a: Parameters<typeof plan>) => {
  const { pick, alt } = plan(...a);
  return [pick?.kind ?? null, alt?.kind ?? null];
};

describe('두 번 이상 이어 나갔으면 목표도 출주표도 아닌 레이스는 추천하지 않는다', () => {
  it('훈련이 약해서 고르던 레이스: 다른 추천이 없으면 대안만 내지 않는다', () => {
    for (const n of [undefined, null, 0, 1]) expect(kinds(n)[0]).toBe('race');
    for (const n of [2, 3]) expect(kinds(n)).toEqual([null, null]);
  });
  it('훈련을 추천하면 레이스는 대안에 남고, 이어 나간 수를 함께 낸다', () => {
    const { pick, alt } = plan(2, {}, { menus: [hot] });
    expect(pick).toMatchObject({ kind: 'training' });
    expect(alt).toMatchObject({ kind: 'race', inRow: 2 });
  });
  it('평가회가 체력을 채워 주는 턴: 12월 후반에는 불이익이 없어 그대로이고, 시니어 6월은 쉬기가 먼저다', () => {
    expect(kinds(3, { turn: 24, energy: 40 })[0]).toBe('race');
    const june = { races: [at('경주', 60)] as unknown as Races };
    expect(kinds(null, { turn: 60, energy: 40 }, june)[0]).toBe('race');
    const [pick, alt] = kinds(2, { turn: 60, energy: 40 }, june);
    expect(pick).not.toBe('race');
    expect(alt).toBe('race');
  });
  it('기믹이 권해도 대안으로만 둔다', () => {
    const x: Partial<AdviceInput> = {
      menus: [hot],
      gimmicks: [{ name: '기믹', actions: [{ kind: 'race' }] }],
    };
    expect(kinds(1, {}, x)[0]).toBe('race');
    expect(kinds(2, {}, x)).toEqual(['training', 'race']);
  });
  it('기믹의 다른 행동이 있으면 그것이 먼저다', () => {
    const gimmicks = [{ name: '기믹', actions: [{ kind: 'race' }, { kind: 'outing' }] }] as const;
    expect(kinds(1, { energy: 60 }, { gimmicks })).toEqual(['race', 'outing']);
    expect(kinds(2, { energy: 60 }, { gimmicks })).toEqual(['outing', 'race']);
  });
  it('곧 잃을 특훈권과 계획을 채울 마지막 기회는 대안에 남는다', () => {
    const june = { races: [at('경주', 60)] as unknown as Races };
    const ticket: TrainingMenuRead = {
      ...weak,
      island: { gain: 60, left: 0, goal: 'ticket', evalTurns: 6, done: false },
      islandSpecial: { state: 'ready', friends: 2, hint: false },
    };
    const saved = plan(2, { turn: 60, energy: 40 }, { ...june, menus: [ticket] });
    expect(saved.alt).toMatchObject({ kind: 'special', why: 'expiring' });
    const fills: TrainingMenuRead = {
      ...weak,
      island: { gain: 60, left: 0, goal: 'plan', evalTurns: 1, done: false },
    };
    const last = plan(
      2,
      { mood: 'bad' },
      { menus: [fills], gimmicks: [{ name: '기믹', actions: [{ kind: 'race' }] }] },
    );
    expect(last.pick).toMatchObject({ kind: 'outing' });
    expect(last.alt).toMatchObject({ kind: 'training', facts: { plan: 1 } });
  });
  it('목표의 레이스와 출주표는 그대로다', () => {
    const goal = { text: '팬을 5000명 모은다', status: 'short' as const, fansLeft: null };
    expect(plan(3, { goal }).pick).toMatchObject({ kind: 'race', why: 'goal', inRow: 3 });
    const state = {
      ...replay([]),
      entries: [{ turn: 20, raceId: '경주' }],
    } as unknown as AdviceInput['state'];
    expect(plan(3, {}, { state }).pick).toMatchObject({ why: 'entry', inRow: 3 });
  });
});

it('클라이맥스는 세 번까지 나가는 것이 기본이라 세 번부터 대안으로 둔다', () => {
  const x = { scenarioId: 'climax', menus: [hot] };
  expect(kinds(2, {}, x)[0]).toBe('race');
  expect(kinds(3, {}, x)).toEqual(['training', 'race']);
});

it('바로 앞이 레이스가 아니었음을 알면 이어 나갈 때의 불이익을 말하지 않는다', () => {
  expect(plan(null).pick).toMatchObject({ kind: 'race', streakRisk: true });
  expect(plan(0).pick).toMatchObject({ kind: 'race', streakRisk: false });
  expect(plan(0).pick).not.toHaveProperty('inRow');
  expect(plan(1).pick).toMatchObject({ inRow: 1 });
});

it('목표까지 계승이 남아 있으면 적성이 오를 수 있다고 알린다. 앞세우는 것은 그대로다', () => {
  const goal = { text: '팬을 5000명 모은다', status: 'short' as const, fansLeft: null };
  const races = { races: [at('경주', 29)] as unknown as Races, menus: [hot] };
  const near = plan(null, { turn: 29, turnsLeft: 2, goal }, races).pick;
  expect(near).toMatchObject({ kind: 'race', last: true });
  expect(near).not.toHaveProperty('mayGrow');
  expect(plan(null, { turn: 29, turnsLeft: 4, goal }, races).pick).toMatchObject({
    kind: 'race',
    last: true,
    mayGrow: true,
  });
});
