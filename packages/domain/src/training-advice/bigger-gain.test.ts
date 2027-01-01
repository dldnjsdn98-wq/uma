/** 우정 1명인 훈련보다 상승량이 훨씬 큰 훈련(T28 G8) */
import { describe, expect, it } from 'vitest';
import type { TrainingPartner } from '@uma/schema/capture';
import { replay, type StatName } from '../training/index.ts';
import {
  trainingAdvice,
  type AdviceGroup,
  type AdviceInput,
  type AdviceTurn,
  type TrainingMenuRead,
} from './index.ts';

const STATS: StatName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];
interface Pressed {
  stat: StatName;
  gain: number | null;
  pt?: number;
  fail?: number | null;
  friends?: number;
  /** 쌓을 서포트 */
  bond?: number;
}
const face = (friendship: boolean): TrainingPartner => ({
  type: 'speed',
  band: friendship ? 'orange' : 'blue',
  bond: friendship ? 85 : 30,
  hint: false,
  friendship,
});
const plan = (
  list: Pressed[],
  t: Partial<AdviceTurn> = {},
  x: Partial<AdviceInput> = {},
  off: AdviceGroup[] = [],
) => {
  const menus = list.map(
    ({ stat, gain, pt = 20, fail = 0, friends = 0, bond = 0 }): TrainingMenuRead => ({
      selected: stat,
      gains: STATS.map((s) => (s === stat ? gain : 0)),
      skillPt: pt,
      failRate: fail,
      partners: [
        ...Array.from({ length: friends }, () => face(true)),
        ...Array.from({ length: bond }, () => face(false)),
      ],
      friendshipButtons: STATS.map((s) => list.some((p) => p.stat === s && !!p.friends)),
      hintButtons: STATS.map(() => false),
    }),
  );
  return trainingAdvice(
    {
      state: replay([]),
      turn: { turn: 28, turnsLeft: 5, stats: [], skillPt: 500, mood: 'best', energy: 90, ...t },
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
};
const ONE: Pressed = { stat: 'speed', gain: 42, pt: 18, friends: 1 };
const BIG: Pressed = { stat: 'power', gain: 62, pt: 18 };
const stat = (p: ReturnType<typeof plan>) => p.pick?.kind === 'training' && p.pick.facts.stat;

describe('우정 1명보다 20 이상 더 오르는 훈련', () => {
  it('더 오르는 훈련이 추천이고 우정 훈련은 대안이다', () => {
    const p = plan([ONE, BIG]);
    expect(p.pick).toMatchObject({ facts: { stat: 'power' }, over: { stat: 'speed', by: 20 } });
  });
  it('스킬 Pt도 많으면 우정 훈련을 대안으로 견준다', () => {
    const p = plan([ONE, { ...BIG, pt: 51 }]);
    expect(p.alt).toMatchObject({
      facts: { stat: 'speed' },
      versus: { better: 'friendship', worse: 'skillPt' },
    });
  });
  it('여럿이면 가장 많이 오르는 것이다', () => {
    expect(stat(plan([ONE, BIG, { stat: 'guts', gain: 80 }]))).toBe('guts');
  });
  it.each<[string, Pressed, Pressed]>([
    ['20보다 적게 더 오름', ONE, { ...BIG, gain: 61 }],
    ['스킬 Pt가 적음', ONE, { ...BIG, pt: 17 }],
    ['실패율이 상한을 넘음', ONE, { ...BIG, fail: 16 }],
    ['실패율을 못 읽음', { ...ONE, fail: null }, BIG],
    ['상승량을 못 읽음', ONE, { ...BIG, gain: null }],
    ['우정이 2명', { ...ONE, friends: 2 }, BIG],
    ['우정 훈련에 쌓을 서포트도 있음', { ...ONE, bond: 2 }, BIG],
  ])('%s: 먼저 두지 않는다', (_, one, big) => {
    const p = plan([one, big]);
    expect(p.pick).not.toHaveProperty('over');
    expect([p.pick, p.alt]).not.toContainEqual(
      expect.objectContaining({ over: expect.anything() }),
    );
  });
  it('데뷔 전, 인자작, 다른 시나리오, 시나리오 추천을 껐을 때는 그대로다', () => {
    const menus = [ONE, BIG];
    expect(stat(plan(menus, { turn: 9, turnsLeft: 3 }))).toBe('speed');
    expect(stat(plan(menus, {}, { factorRun: true }))).toBe('speed');
    expect(stat(plan(menus, {}, { scenarioId: 'ura' }))).toBe('speed');
    expect(stat(plan(menus, {}, {}, ['scenario']))).toBe('speed');
  });
  it('앞에 뒀다고 해서 다른 훈련을 더 눌러 보거나 다시 눌러 보라고 하지 않는다', () => {
    const p = plan([ONE, BIG]);
    expect(p.pick).not.toHaveProperty('more');
    const again = plan([ONE, BIG, { stat: 'wit', gain: 10, pt: 10, friends: 1, fail: null }]);
    expect(stat(again)).toBe('power');
  });
  it('체력이 낮으면 실패율이 0%일 때만 휴식보다 먼저다', () => {
    expect(stat(plan([ONE, BIG], { energy: 45 }))).toBe('power');
    expect(stat(plan([ONE, { ...BIG, fail: 5 }], { energy: 45 }))).toBe('speed');
  });
});
