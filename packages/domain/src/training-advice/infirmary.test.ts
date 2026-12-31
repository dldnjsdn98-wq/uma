/** 켜진 [양호실](T31 H4): 차례의 근거가 없어 대안으로 내고, 다른 추천이 하나도 없을 때만 추천이다 */
import { describe, expect, it } from 'vitest';
import type { TrainingPartner } from '@uma/schema/capture';
import type { Race } from '@uma/schema/data';
import { replay, type StatName } from '../training/index.ts';
import {
  trainingAdvice,
  turnActions,
  type AdviceGroup,
  type AdviceInput,
  type AdviceTurn,
  type TrainingMenuRead,
} from './index.ts';

const STATS: StatName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];
const LIT = { kind: 'infirmary', why: 'lit' };
const friend: TrainingPartner = {
  type: 'speed',
  band: 'orange',
  bond: 85,
  hint: false,
  friendship: true,
};
const press = (
  selected: StatName,
  friends = 0,
  x: Partial<TrainingMenuRead> = {},
): TrainingMenuRead => ({
  selected,
  gains: STATS.map((s) => (s === selected ? 10 : 0)),
  skillPt: 5,
  failRate: 0,
  partners: Array.from({ length: friends }, () => friend),
  friendshipButtons: STATS.map((s) => s === selected && friends > 0),
  hintButtons: STATS.map(() => false),
  ...x,
});
const ALL = STATS.map((s) => press(s));
const input = (
  t: Partial<AdviceTurn>,
  menus: TrainingMenuRead[] = [],
  x: Partial<AdviceInput> = {},
): AdviceInput => ({
  state: replay([]),
  turn: {
    turn: 45,
    turnsLeft: 5,
    stats: [],
    skillPt: 500,
    mood: 'best',
    energy: 90,
    infirmary: true,
    ...t,
  },
  scenarioId: null,
  trainee: 't',
  runnerCardId: null,
  targetStats: null,
  gradeOf: () => null,
  skills: null,
  tiers: null,
  events: null,
  menus,
  ...x,
});
const two = (...a: Parameters<typeof input>) => {
  const { pick, alt } = trainingAdvice(input(...a));
  return { pick, alt };
};

describe('양호실', () => {
  it('추천은 그대로 두고 대안이 된다: 휴식, 우정 훈련', () => {
    expect(two({ energy: 30 })).toMatchObject({ pick: { kind: 'rest' }, alt: LIT });
    expect(two({}, [press('speed', 2), press('wit')])).toMatchObject({
      pick: { kind: 'training', facts: { stat: 'speed' } },
      alt: LIT,
    });
  });
  it('꺼졌거나 모르면 아무것도 바뀌지 않는다', () => {
    const { infirmary: _, ...known } = input({ energy: 30 }).turn!;
    const base = trainingAdvice({ ...input({}), turn: known });
    expect(base.alt).not.toMatchObject(LIT);
    expect(trainingAdvice({ ...input({}), turn: { ...known, infirmary: false } })).toEqual(base);
  });
  it('훈련을 보기 전에는 대안만 낸다. 다섯을 다 읽고도 추천할 것이 없으면 추천이다', () => {
    expect(two({})).toEqual({ pick: null, alt: LIT });
    expect(two({}, ALL.slice(1))).toEqual({ pick: null, alt: LIT });
    expect(two({}, ALL)).toEqual({ pick: LIT, alt: null });
    // 못 읽은 훈련이 있으면 더 나은 훈련이 있을 수 있다
    const unread = press('wit', 0, { failRate: null });
    expect(two({}, [...ALL.slice(0, 4), unread])).toEqual({ pick: null, alt: LIT });
  });
  it('출주표의 레이스가 먼저다', () => {
    const state = replay([
      { kind: 'race-entries', key: 'e', seq: 1, at: 0, entries: [{ turn: 45, raceId: '1' }] },
    ]);
    const races = [{ id: '1', nameKo: '가', grade: 'G1', schedule: [] }] as unknown as Race[];
    expect(two({}, [press('speed', 2)], { state, races })).toMatchObject({
      pick: { kind: 'race', why: 'entry' },
      alt: LIT,
    });
  });
  it('이번에 놓치면 안 되는 대안과 이번 턴의 공략은 밀어내지 않는다', () => {
    // 안 눌러 본 우정 훈련
    const lit = press('wit', 0, { friendshipButtons: [true, false, false, false, false] });
    expect(two({ energy: 30 }, [lit]).alt).toMatchObject({ kind: 'press', why: 'friendship' });
    // 체력이 넉넉해 대안에 둔 공략의 휴식
    const gimmicks = [{ name: '준비', actions: [{ kind: 'rest' as const }] }];
    expect(two({}, [press('speed', 2)], { gimmicks }).alt).toMatchObject({ gimmick: '준비' });
  });
  it('추천이 눌러 보기면 실제로 할 행동인 대안을 남긴다', () => {
    const blind = press('wit', 2, { failRate: null });
    const { pick, alt } = two({ energy: 30 }, [blind]);
    expect(pick).toMatchObject({ kind: 'press', why: 'reread' });
    expect(alt).toMatchObject({ kind: 'rest' });
  });
  it('훈련으로 특훈권이 버려지는 것은 추천의 이유에 남는다(무인도)', () => {
    const island = { gain: 90, left: 0, goal: 'ticket' as const, evalTurns: 6, done: false };
    const islandSpecial = { state: 'ready' as const, friends: 0, hint: false };
    const menus = [press('speed', 2, { island, islandSpecial })];
    const x = { scenarioId: 'mujinto' };
    expect(two({ infirmary: false }, menus, x).alt).toMatchObject({ kind: 'special' });
    const { pick, alt } = two({}, menus, x);
    expect(pick).toMatchObject({ kind: 'training', ticket: true });
    expect(alt).toEqual(LIT);
  });
  it('레이스만 하는 날, 파이널즈, 체력 추천을 껐을 때는 없다', () => {
    const off = new Set<AdviceGroup>(['condition']);
    for (const t of [{ turnsLeft: 0 }, { turn: 73 }])
      expect(two(t)).toEqual({ pick: null, alt: null });
    expect(trainingAdvice(input({}), off)).toMatchObject({ pick: null, alt: null });
  });
  it('AI에게 묻는 행동의 목록에도 켜졌을 때만 있다', () => {
    const has = (t: Partial<AdviceTurn>, off: AdviceGroup[] = []) =>
      turnActions(input(t), new Set(off)).some((a) => a.kind === 'infirmary');
    expect(has({})).toBe(true);
    expect(has({ infirmary: false })).toBe(false);
    expect(has({}, ['condition'])).toBe(false);
  });
});
