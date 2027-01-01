/** APK 153 실기기 점검의 D397: 다음 턴의 목표 레이스로 특훈권이 버려짐(무인도 30턴). 값은 그 턴의 로그에서 옮겼다(적지 않은 칸은 채웠다) */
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
const friend = (type: StatName): TrainingPartner => ({
  type,
  band: 'orange',
  bond: 85,
  hint: false,
  friendship: true,
});
/** 우정 훈련. left = 이 훈련 뒤에 다음 특훈권까지 남는 Pt */
const menu = (
  selected: StatName,
  gain: number,
  left: number,
  friends: number | null,
  trained = 1,
): TrainingMenuRead => ({
  selected,
  gains: STATS.map((s) => (s === selected ? 12 : 0)),
  skillPt: 5,
  failRate: 0,
  partners: Array.from({ length: trained }, () => friend(selected)),
  friendshipButtons: STATS.map((s) => trained > 0 && s === selected),
  hintButtons: STATS.map(() => false),
  island: { gain, left, goal: 'plan', evalTurns: 6, done: false },
  islandSpecial: { state: 'ready', friends, hint: false },
});
const main = (left: number, raceGain: number | null = 22): AdviceTurn['islandMain'] => ({
  left,
  goal: 'plan',
  done: false,
  raceGain,
});
const goal = (text: string | null) => ({ text, status: 'entry' as const, fansLeft: null });
const plan = (t: Partial<AdviceTurn>, menus: TrainingMenuRead[], x: Partial<AdviceInput> = {}) =>
  trainingAdvice({
    state: replay([]),
    turn: {
      turn: 30,
      turnsLeft: 1,
      stats: [],
      skillPt: 500,
      mood: 'best',
      energy: 90,
      goal: goal('사츠키상에서 5착 이내'),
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
    menus,
    ...x,
  });

describe('훈련하면 다음 턴의 목표 레이스로 버려짐(118pt, 지능 +92)', () => {
  const at = (t: Partial<AdviceTurn>, left = 26, friends = 0) =>
    plan({ islandMain: main(left + 92), ...t }, [menu('wit', 92, left, friends)]);
  it('우정이 적어도 섬 특훈이 대안이고, 다음 턴의 레이스 때문이라고 한다', () => {
    const p = at({});
    expect(p.pick).toMatchObject({ kind: 'training', facts: { stat: 'wit' } });
    expect(p.alt).toMatchObject({ kind: 'special', why: 'expiring', race: 'training' });
  });
  it('섬 특훈의 우정이 3명이면 추천이다', () => {
    expect(at({}, 26, 3).pick).toMatchObject({ kind: 'special', race: 'training' });
  });
  it('목표 레이스로 오르는 가장 작은 값(61)까지만 말한다', () => {
    expect(at({}, 61).alt).toMatchObject({ kind: 'special', race: 'training' });
    expect(at({}, 62).alt?.kind).not.toBe('special');
  });
  it('다음 턴이 레이스가 아니거나 남은 턴을 모르면 말하지 않는다', () => {
    for (const turnsLeft of [2, null]) expect(at({ turnsLeft }).alt?.kind).not.toBe('special');
  });
  it('평가회의 턴에는 말하지 않는다: 새 계획이 0에서 시작한다', () => {
    for (const turn of [24, 48]) expect(at({ turn }).alt?.kind).not.toBe('special');
  });
  it('특훈권이 없거나 계획을 채웠으면 말하지 않는다', () => {
    const wit = menu('wit', 92, 26, 0);
    const none = {
      ...wit,
      islandSpecial: { state: 'none' as const, friends: null, hint: null },
    };
    const done = { ...wit, island: { ...wit.island!, left: null, goal: null, done: true } };
    for (const m of [none, done]) expect(plan({}, [m]).alt).toBeNull();
  });
  it('레이스가 추천이면 대안인 훈련의 이유에 표시한다. 그 레이스로도 버려진다', () => {
    const races = [
      {
        id: '1',
        nameKo: 'G2',
        grade: 'G2',
        terrain: 'turf',
        distance: 1600,
        schedule: [{ year: 2, month: 3, half: 2 }],
      },
    ] as unknown as NonNullable<AdviceInput['races']>;
    const aptitudes = { turf: 7, dirt: 1, short: 5, mile: 7, middle: 6, long: 1 };
    const race = (left: number, raceGain: number | null) =>
      plan({ islandMain: main(left, raceGain) }, [menu('wit', 92, left - 92, 0)], {
        races,
        aptitudes,
      });
    const p = race(118, 22);
    expect(p.alt).toMatchObject({ kind: 'training', ticket: 'race' });
    // 118 - 22 = 96은 목표 레이스로 닿지 않는다
    expect(p.pick).toMatchObject({ kind: 'race' });
    expect(p.pick).not.toHaveProperty('ticket');
    expect(race(118, 60).pick).toMatchObject({ kind: 'race', ticket: 'sure' });
  });
});

describe('무엇을 하든 다음 턴의 목표 레이스로 버려짐', () => {
  const at = (friends: number | null, trained = 1, x: Partial<AdviceTurn> = {}) =>
    plan({ islandMain: main(40), ...x }, [menu('wit', 92, 0, friends, trained)]);
  it('섬 특훈의 우정이 1명이어도 추천이다. 체력이 낮아도 휴식보다 먼저다', () => {
    for (const energy of [90, 36])
      expect(at(1, 1, { energy }).pick).toMatchObject({ kind: 'special', race: 'any' });
  });
  it('우정이 없으면 추천할 다른 것이 없을 때만 추천이다', () => {
    expect(at(0).pick).toMatchObject({ kind: 'training' });
    expect(at(0).alt).toMatchObject({ kind: 'special', race: 'any' });
    expect(at(0, 0).pick).toMatchObject({ kind: 'special', race: 'any' });
  });
  it('우정이 더 많은 훈련이 있으면 그 훈련이 먼저다', () => {
    expect(at(1, 2).pick).toMatchObject({ kind: 'training' });
    expect(at(1, 2).alt).toMatchObject({ kind: 'special', race: 'any' });
  });
  it('메뉴에 남은 양이 있으면 메인의 값이 없어도 안다', () => {
    const p = plan({}, [menu('wit', 20, 30, 1)]);
    expect(p.pick).toMatchObject({ kind: 'special', race: 'any' });
  });
});

describe('다음 턴에 정해진 레이스가 없으면 말하지 않는다', () => {
  const raceOf = (text: string | null, x: Partial<AdviceInput> = {}) => {
    const p = plan({ islandMain: main(118), goal: goal(text) }, [menu('wit', 92, 26, 0)], x);
    return [p.pick, p.alt].some((c) => !!c && ('race' in c || c.ticket === 'race'));
  };
  it('목표가 레이스 하나를 가리킬 때만이다. 팬 수나 여러 번 이기는 목표의 날에는 섬 특훈도 할 수 있다', () => {
    for (const x of ['사츠키상에서 5착 이내', '재팬컵에서 1착', '킨코상에 출전'])
      expect(raceOf(x), x).toBe(true);
    for (const x of ['팬을 5000명 모은다', 'G1 레이스에서 3착 이내 2회', '중상을 3승'])
      expect(raceOf(x), x).toBe(false);
  });
  it('글자를 못 읽었거나 잘못 읽었으면 육성마의 팬 수 목표로 보고, 그것도 모르면 말하지 않는다', () => {
    expect(raceOf(null)).toBe(false);
    expect(raceOf('벚꽃상에서 l착')).toBe(false);
    expect(raceOf('벚꽃상에서 l착', { fanGoals: [] })).toBe(true);
    expect(raceOf('패을 5000명 모은다', { fanGoals: [] })).toBe(false);
    expect(raceOf(null, { fanGoals: [{ turn: 31, fans: 5000 }] })).toBe(false);
    expect(raceOf(null, { fanGoals: [{ turn: 48, fans: 5000 }] })).toBe(true);
  });
});
