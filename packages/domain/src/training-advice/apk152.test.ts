/** APK 152 실기기 점검에서 나온 결함: D386, D387. 값은 그 턴의 로그에서 옮겼다(적지 않은 칸은 채웠다) */
import { describe, expect, it } from 'vitest';
import type { TrainingPartner } from '@uma/schema/capture';
import { replay, type StatName } from '../training/index.ts';
import {
  trainingAdvice,
  type AdviceInput,
  type AdviceTurn,
  type TrainingMenuRead,
} from './index.ts';

const STATS: StatName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];
const face = (type: TrainingPartner['type']): TrainingPartner => ({
  type,
  band: 'blue',
  bond: 40,
  hint: false,
  friendship: false,
});
const menu = (
  selected: StatName,
  failRate: number,
  partners: TrainingPartner[],
  x: Partial<TrainingMenuRead> = {},
): TrainingMenuRead => ({
  selected,
  gains: STATS.map((s) => (s === selected ? 12 : 0)),
  skillPt: 5,
  failRate,
  partners,
  friendshipButtons: STATS.map(() => false),
  hintButtons: STATS.map(() => false),
  ...x,
});
const plan = (t: Partial<AdviceTurn>, menus: TrainingMenuRead[], x: Partial<AdviceInput> = {}) =>
  trainingAdvice({
    state: replay([]),
    turn: { turn: 7, turnsLeft: 6, stats: [], skillPt: 150, mood: 'normal', energy: 90, ...t },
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
  });

describe('D386 추천이 휴식인데 대안이 실패율 28% 훈련(7턴, 체력 35)', () => {
  const speed = (failRate: number) => menu('speed', failRate, [face('power'), face('wit')]);
  it('실패율이 상한을 넘는 훈련은 대안으로도 내지 않는다. 대신할 것이 없으면 비운다', () => {
    const p = plan({ energy: 35 }, [speed(28)]);
    expect(p.pick).toMatchObject({ kind: 'rest', why: 'energy' });
    expect(p.alt).toBeNull();
  });
  it('상한까지는 전처럼 대안이고, 위험한 훈련 뒤의 안전한 훈련이 대신한다', () => {
    expect(plan({ energy: 35 }, [speed(15)]).alt).toMatchObject({ facts: { stat: 'speed' } });
    const power = menu('power', 8, [face('speed'), face('wit')]);
    expect(plan({ energy: 35 }, [speed(28), power]).alt).toMatchObject({
      facts: { stat: 'power' },
    });
  });
  it('출주표의 레이스나 다시 눌러 보기가 추천이어도 같고, 비는 자리는 다른 대안이 채운다', () => {
    const races = [20, 21].map((t) => ({
      id: `${t}`,
      nameKo: `레이스${t}`,
      grade: 'G3',
      terrain: 'turf',
      distance: 1600,
      schedule: [{ year: 1, month: Math.ceil(t / 2), half: t % 2 ? 1 : 2 }],
    })) as unknown as NonNullable<AdviceInput['races']>;
    const aptitudes = { turf: 7, dirt: 1, short: 5, mile: 7, middle: 6, long: 1 };
    const goal = { text: '팬을 5000명 모은다', status: 'short' as const, fansLeft: 3000 };
    const turn = { turn: 20, turnsLeft: 4, energy: 55, goal };
    const x = { races, aptitudes, scenarioId: 'ura' };
    // 위험한 훈련은 추천도 아니다(D495). 체력이 50보다 많으면 목표의 레이스가 그 자리에 선다
    const goalRace = plan(turn, [speed(16)], x);
    expect([goalRace.pick, goalRace.alt]).toMatchObject([{ kind: 'race', why: 'goal' }, null]);
    // 레이스를 두 번 말하지 않는다
    const state = { ...replay([]), entries: [{ turn: 20, raceId: '20' }] };
    const entry = plan(turn, [speed(16)], { ...x, state });
    expect([entry.pick, entry.alt]).toMatchObject([{ why: 'entry' }, null]);
    const wit = { ...menu('wit', 0, [face('speed'), face('guts')]), failRate: null };
    const again = plan(turn, [speed(16), wit], x);
    expect(again.pick).toMatchObject({ kind: 'press', why: 'reread' });
    expect(again.alt).toMatchObject({ kind: 'race', why: 'goal' });
  });
  it('합숙 마지막 턴의 우정 훈련은 올린 상한까지 대안이다', () => {
    const friend = (type: StatName) => ({
      ...face(type),
      band: 'orange' as const,
      bond: 85,
      friendship: true,
    });
    const at = (failRate: number) =>
      plan({ turn: 40, turnsLeft: 9 }, [
        menu('power', 0, [friend('power'), friend('power')]),
        menu('speed', failRate, [friend('speed')], { skillPt: 20 }),
      ]);
    expect(at(17).pick).toMatchObject({ facts: { stat: 'power' } });
    expect(at(17).alt).toMatchObject({ facts: { failRate: 17, safeFail: 17 } });
    expect(at(18).alt).toBeNull();
  });
});

describe('D387 메뉴를 연 첫 1초만 섬 특훈을 추천(13턴)', () => {
  const at = (friends: number | null, specialReading: boolean, x: Partial<AdviceInput> = {}) =>
    plan(
      { turn: 13, turnsLeft: 11 },
      [
        menu('wit', 0, [], {
          friendshipButtons: STATS.map(() => (friends == null ? null : false)),
          island: { gain: 40, left: 20, goal: 'ticket', evalTurns: 11, done: false },
          islandSpecial: { state: 'ready', friends, hint: true },
        }),
      ],
      { specialReading, ...x },
    );
  it('우정 수를 읽는 중이면 섬 특훈을 말하지 않는다. 0명으로 읽혀도 그대로다', () => {
    expect([at(null, true).pick, at(null, true).alt]).toEqual([null, null]);
    expect([at(0, false).pick, at(0, false).alt]).toEqual([null, null]);
  });
  it('끝내 못 읽었으면 말하고, 수를 읽었으면 읽는 중이어도 따른다', () => {
    expect(at(null, false).pick).toMatchObject({ kind: 'special', why: 'expiring' });
    expect(at(2, true).pick).toMatchObject({ kind: 'special', friends: 2 });
  });
  it('우정 수와 관계없이 사라지는 때(클래식 합숙 전)는 기다리지 않는다', () => {
    const turn = { turnsLeft: 9, stats: [], skillPt: 0, mood: 'normal' as const, energy: 90 };
    expect(at(null, true, { turn: { ...turn, turn: 36 } }).pick).toMatchObject({ why: 'camp' });
  });
});

describe('D385 레이스로 특훈권이 버려짐(14턴)', () => {
  const races = [
    {
      id: '1',
      nameKo: '코스모스상',
      grade: 'OP',
      terrain: 'turf',
      distance: 1600,
      schedule: [{ year: 1, month: 7, half: 2 }],
    },
  ] as unknown as NonNullable<AdviceInput['races']>;
  const aptitudes = { turf: 7, dirt: 1, short: 5, mile: 7, middle: 6, long: 1 };
  const goal = { text: '팬을 5000명 모은다', status: 'short' as const, fansLeft: 3752 };
  const main = { left: 12, goal: 'ticket' as const, done: false, raceGain: 21 };
  const at = (islandMain: AdviceTurn['islandMain'], menus: TrainingMenuRead[] = [], turn = 14) =>
    plan({ turn, turnsLeft: 10, goal, islandMain }, menus, { races, aptitudes }).pick;
  const wit = (state: 'ready' | 'none' | 'locked', left: number) =>
    menu('wit', 12, [], {
      island: { gain: 40, left, goal: 'ticket', evalTurns: 10, done: false },
      islandSpecial: { state, friends: 0, hint: true },
    });
  it('메인에서는 특훈권이 있는지 몰라, 있으면 버려진다고 한다', () => {
    expect(at(main)).toMatchObject({ kind: 'race', ticket: 'if' });
  });
  it('메뉴에서 특훈권을 봤으면 버려진다고 한다. 없거나 잠겼으면 말하지 않는다', () => {
    const race = (state: 'ready' | 'none' | 'locked') => {
      const p = plan({ turnsLeft: 10, turn: 14, goal, islandMain: main }, [wit(state, 60)], {
        races,
        aptitudes,
      });
      return [p.pick, p.alt].find((c) => c?.kind === 'race');
    };
    expect(race('ready')).toMatchObject({ ticket: 'sure' });
    for (const state of ['none', 'locked'] as const) {
      expect(race(state)).toBeDefined();
      expect(race(state)).not.toHaveProperty('ticket');
    }
  });
  it('레이스의 건설 Pt가 모자라거나 계획을 채웠으면 말하지 않고, 못 읽었으면 단정하지 않는다', () => {
    for (const x of [{ left: 22 }, { done: true, left: null, goal: null }, { raceGain: null }])
      expect(at({ ...main, ...x })).not.toHaveProperty('ticket');
    expect(at(undefined)).not.toHaveProperty('ticket');
    // 메뉴에서 곧 나온다는 것만 안다
    const p = plan({ turn: 14, turnsLeft: 10, goal }, [wit('ready', 0)], { races, aptitudes });
    expect([p.pick, p.alt].find((c) => c?.kind === 'race')).toMatchObject({ ticket: true });
  });
});
