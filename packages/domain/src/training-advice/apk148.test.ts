/** APK 148 실기기 결과(무인도 본육성 1~18턴)에서 나온 결함: D367, D370. 값은 그 턴의 로그에서 옮겼다 */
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
const face = (
  type: TrainingPartner['type'],
  band: TrainingPartner['band'],
  bond: number,
): TrainingPartner => ({ type, band, bond, hint: false, friendship: false });
const menu = (
  selected: StatName,
  gains: number[],
  skillPt: number,
  failRate: number,
  partners: TrainingPartner[],
  x: Partial<TrainingMenuRead> = {},
): TrainingMenuRead => ({
  selected,
  gains,
  skillPt,
  failRate,
  partners,
  friendshipButtons: STATS.map(() => false),
  hintButtons: STATS.map(() => false),
  ...x,
});
const plan = (
  t: Partial<AdviceTurn> & Pick<AdviceTurn, 'turn'>,
  menus: TrainingMenuRead[],
  x: Partial<AdviceInput> = {},
) =>
  trainingAdvice({
    state: replay([]),
    turn: { turnsLeft: 7, stats: [], skillPt: 278, mood: 'normal', energy: null, ...t },
    scenarioId: 'mujinto',
    trainee: 't',
    runnerCardId: 't',
    targetStats: { speed: 1850, stamina: 1200, power: 1700, guts: 1300, wit: 1300 },
    gradeOf: () => null,
    skills: null,
    tiers: null,
    events: null,
    menus,
    races: [],
    ...x,
  });

describe('D367 체력을 모를 때(5턴)', () => {
  const turn = { turn: 5, stats: [146, 214, 174, 126, 137] };
  const speed = menu('speed', [19, 0, 3, 0, 0], 11, 12, [face('power', 'blue', 40)]);
  const power = menu('power', [0, 6, 23, 0, 0], 15, 11, [
    face('stamina', 'green', 63),
    face('speed', 'blue', 31),
  ]);
  const wit = menu('wit', [6, 0, 0, 0, 10], 7, 0, []);
  it('실패율이 안전선을 넘는 훈련을 추천하지 않는다. 다른 것이 없으면 비워 둔다', () => {
    const p = plan(turn, [speed, power]);
    expect([p.pick, p.alt]).toEqual([null, null]);
  });
  it('못 읽은 훈련이 있으면 다시 눌러 보게 하고, 위험한 훈련은 대안에 둔다', () => {
    const p = plan(turn, [power, { ...wit, failRate: null }]);
    expect(p.pick).toMatchObject({ kind: 'press', why: 'reread', stats: ['wit'] });
    expect(p.alt).toMatchObject({ facts: { stat: 'power', failRate: 11 } });
  });
  it('안전한 훈련이 있으면 그것이 추천이고, 위험한 훈련은 실패율과 함께 대안에만 나온다', () => {
    const p = plan(turn, [speed, power, wit]);
    expect(p.pick).toMatchObject({ kind: 'training', facts: { stat: 'wit' } });
    expect(p.alt).toMatchObject({ facts: { stat: 'power', failRate: 11 } });
  });
  it('위험한 훈련을 건너뛰어 레이스를 추천하지 않는다: 레이스도 체력을 쓴다', () => {
    const races = [
      {
        id: '1',
        nameKo: 'G1',
        grade: 'G1',
        terrain: 'turf',
        distance: 1600,
        schedule: [15, 16].map((t) => ({ year: 1, month: 8, half: t - 14 })),
      },
    ] as unknown as NonNullable<AdviceInput['races']>;
    const aptitudes = { turf: 7, dirt: 1, short: 5, mile: 7, middle: 6, long: 1 };
    const goal = { text: '팬을 5000명 모은다', status: 'short' as const, fansLeft: null };
    const p = plan({ ...turn, turn: 15, goal }, [speed, power], { races, aptitudes });
    expect(p.pick).toBeNull();
  });
  it('평가회 전에 계획을 채울 마지막 기회는 위험해도 대안에 남는다', () => {
    const island = { gain: 78, left: 0, goal: 'plan' as const, evalTurns: 1, done: false };
    const p = plan(turn, [{ ...power, island }, wit]);
    expect(p.pick).toMatchObject({ facts: { stat: 'wit' } });
    expect(p.alt).toMatchObject({ facts: { stat: 'power', plan: 1 } });
    expect(plan(turn, [{ ...power, island }]).alt).toMatchObject({ facts: { plan: 1 } });
  });
  it('체력을 알면 휴식이 먼저다', () => {
    expect(plan({ ...turn, energy: 43 }, [speed, power]).pick).toMatchObject({ kind: 'rest' });
  });
});

describe('D370 특훈권이 버려지는 훈련(17턴)', () => {
  const turn = { turn: 17, stats: [278, 282, 250, 168, 277], skillPt: 353, energy: 47 };
  const special = { state: 'ready' as const, friends: 0, hint: true };
  const guts = (left: number, x: Partial<TrainingMenuRead> = {}) =>
    menu('guts', [3, 0, 7, 19, 0], 16, 6, [face('power', 'blue', 40), face('power', 'green', 64)], {
      island: { gain: 88, left, goal: 'ticket', evalTurns: 7, done: false },
      islandSpecial: special,
      ...x,
    });
  it('우정이 적어도 섬 특훈이 대안에 나온다. 체력이 낮아도 휴식보다 먼저다', () => {
    const p = plan(turn, [guts(0, { failRate: 0 })]);
    expect(p.pick).toMatchObject({ kind: 'training', facts: { stat: 'guts' } });
    expect(p.alt).toMatchObject({ kind: 'special', why: 'expiring', friends: 0 });
  });
  it('다음 특훈권에 닿지 않거나, 특훈권이 없거나, 이미 계획을 채웠으면 말하지 않는다', () => {
    const none = { ...special, state: 'none' as const };
    const done = { gain: 88, left: null, goal: null, evalTurns: 7, done: true };
    for (const m of [
      guts(125, { failRate: 0 }),
      guts(0, { failRate: 0, islandSpecial: none }),
      guts(0, { failRate: 0, island: done }),
    ]) {
      const p = plan(turn, [m]);
      expect(p.alt?.kind).not.toBe('special');
      expect(p.pick).not.toHaveProperty('ticket');
    }
  });
  // 게이지의 색은 17턴의 것이 아니다: 핵심 힌트 대신 쌓을 서포트를 훈련의 이유로 둔다
  it('대안 자리를 다른 것이 써야 하면 훈련에 표시한다', () => {
    const races = [
      {
        id: '1',
        nameKo: 'G1',
        grade: 'G1',
        terrain: 'turf',
        distance: 1600,
        schedule: [{ year: 1, month: 9, half: 1 }],
      },
    ] as unknown as NonNullable<AdviceInput['races']>;
    const aptitudes = { turf: 7, dirt: 1, short: 5, mile: 7, middle: 6, long: 1 };
    const p = plan({ ...turn, energy: 90 }, [guts(0, { failRate: 0 })], {
      races,
      aptitudes,
    });
    expect(p.pick).toMatchObject({ kind: 'training', ticket: true });
    expect(p.alt).toMatchObject({ kind: 'race', ticket: true });
    // 휴식을 추천할 때의 대안에도 붙는다
    const rest = plan({ ...turn }, [guts(0, { failRate: 12 })]);
    expect(rest.pick).toMatchObject({ kind: 'rest' });
    expect(rest.alt).toMatchObject({ kind: 'training', ticket: true });
  });
  it('기믹이 권한 대안은 덮지 않고 훈련에 표시한다', () => {
    const gimmicks = [{ name: '기믹', actions: [{ kind: 'rest' as const }] }];
    const p = plan({ ...turn, energy: 90 }, [guts(0, { failRate: 0 })], { gimmicks });
    expect(p.pick).toMatchObject({ kind: 'training', ticket: true });
    expect(p.alt).toMatchObject({ kind: 'rest', gimmick: '기믹' });
  });
  it('시나리오 추천을 껐으면 말하지 않는다', () => {
    const p = trainingAdvice(
      {
        ...({} as AdviceInput),
        state: replay([]),
        turn: { turnsLeft: 7, mood: 'normal', ...turn },
        scenarioId: 'mujinto',
        trainee: 't',
        runnerCardId: null,
        targetStats: null,
        gradeOf: () => null,
        skills: null,
        tiers: null,
        events: null,
        menus: [guts(0)],
      },
      new Set(['scenario']),
    );
    for (const c of [p.pick, p.alt]) {
      expect(c?.kind).not.toBe('special');
      expect(c?.ticket).toBeUndefined();
    }
  });
});
