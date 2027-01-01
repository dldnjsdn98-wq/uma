/** 데뷔 전의 우정 쌓기와 곧 버려질 섬 특훈(사용자 결정 2026-12-29): 둘 다 챙길 수 있으면 훈련부터 */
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
const special = { state: 'ready' as const, friends: 0 as number | null, hint: false };
/** 쌓을 서포트가 bond명인 훈련. left = 이 훈련 뒤에 다음 특훈권까지 남는 건설 Pt. 0이면 이번 훈련으로 특훈권이 버려진다 */
const menu = (
  selected: StatName,
  bond: number,
  x: Partial<TrainingMenuRead> = {},
  left = 40,
): TrainingMenuRead => ({
  selected,
  gains: STATS.map((s) => (s === selected ? 12 : 0)),
  skillPt: 5,
  failRate: 0,
  partners: Array.from({ length: bond }, (): TrainingPartner => ({
    type: 'wit',
    band: 'blue',
    bond: 30,
    hint: false,
    friendship: false,
  })),
  friendshipButtons: STATS.map(() => false),
  hintButtons: STATS.map(() => false),
  island: { gain: 60, left, goal: 'ticket', evalTurns: 6, done: false },
  islandSpecial: special,
  ...x,
});
const advise = (
  menus: TrainingMenuRead[],
  t: Partial<AdviceTurn> = {},
  x: Partial<AdviceInput> = {},
  off: AdviceGroup[] = [],
) =>
  trainingAdvice(
    {
      state: replay([]),
      turn: { turn: 6, turnsLeft: 7, stats: [], skillPt: 150, mood: 'normal', energy: 90, ...t },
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
const TRAIN = {
  pick: { kind: 'training', later: true },
  alt: { kind: 'special', why: 'expiring' },
};
const SPECIAL = { kind: 'special', why: 'expiring' };

describe('이번 훈련으로 특훈권이 버려지지 않는 턴', () => {
  it('쌓을 서포트가 2명 이상이면 훈련이 추천이고 섬 특훈은 다음 턴에 한다', () => {
    for (const bond of [2, 3]) {
      const p = advise([menu('speed', 1), menu('power', bond)]);
      expect(p).toMatchObject(TRAIN);
      expect(p.pick).toMatchObject({ facts: { stat: 'power', bond } });
      expect(p.alt).not.toHaveProperty('builds');
    }
    expect(advise([menu('speed', 1), menu('power', 1)]).pick).toMatchObject(SPECIAL);
  });
  it('다음 턴에 메뉴를 쓸 수 없으면 섬 특훈이 먼저다', () => {
    expect(advise([menu('power', 3)], { turnsLeft: 1 }).pick).toMatchObject(SPECIAL);
    // 11턴의 다음은 데뷔전이다. 남은 턴을 못 읽었어도 안다
    const at = (turn: number) => advise([menu('power', 3)], { turn, turnsLeft: null });
    expect(at(11).pick).toMatchObject(SPECIAL);
    expect(at(10)).toMatchObject(TRAIN);
  });
  it('섬 특훈에 우정 훈련이 3명 이상 모였으면 섬 특훈이 먼저다', () => {
    const at = (friends: number | null) =>
      advise([menu('power', 4, { islandSpecial: { ...special, friends } })]).pick;
    expect(at(3)).toMatchObject({ kind: 'special' });
    expect(at(2)).toMatchObject({ kind: 'training' });
    expect(at(null)).toMatchObject({ kind: 'training' });
  });
  it('실패율이 상한을 넘거나 못 읽은 훈련은 앞에 두지 않는다. 체력이 낮으면 0%여야 한다', () => {
    for (const failRate of [16, null])
      expect(advise([menu('power', 3, { failRate })]).pick).toMatchObject(SPECIAL);
    expect(advise([menu('power', 3, { failRate: 15 })])).toMatchObject(TRAIN);
    const tired = { energy: 40 };
    expect(advise([menu('power', 3, { failRate: 5 })], tired).pick).toMatchObject(SPECIAL);
    expect(advise([menu('power', 3)], tired)).toMatchObject(TRAIN);
  });
  it('훈련끼리의 순서는 그대로고, 우정을 쌓지 않는 훈련이 함께 앞서지 않는다', () => {
    expect(advise([menu('speed', 3), menu('power', 4)]).pick).toMatchObject({
      facts: { stat: 'power' },
    });
    const friend = menu('speed', 0, {
      partners: [{ type: 'speed', band: 'orange', bond: 85, hint: false, friendship: true }],
    });
    expect(advise([friend, menu('power', 3)]).pick).toMatchObject({ facts: { stat: 'power' } });
    expect(advise([friend]).pick).toMatchObject(SPECIAL);
  });
  it('안 눌러 본 우정 훈련은 추천 옆에서 알리고, 그 밖에는 더 눌러 보라고 하지 않는다', () => {
    const lit = STATS.map((s) => s === 'speed');
    const p = advise([menu('power', 3, { friendshipButtons: lit })]);
    expect(p).toMatchObject(TRAIN);
    expect(p.pick?.more).toBe('speed');
    for (const bond of [1, 2, 3]) expect(advise([menu('power', bond)]).pick?.more).toBeUndefined();
  });
  it('실패율을 못 읽은 훈련은 그 자리에 설 수 있을 때만 다시 눌러 보게 한다', () => {
    const again = (left: number) =>
      advise([menu('speed', 4, { failRate: null }, left), menu('power', 3)]).pick;
    expect(again(0)).toMatchObject({ kind: 'training', facts: { stat: 'power' } });
    expect(again(40)).toMatchObject({ kind: 'press', why: 'reread', stats: ['speed'] });
  });
  it('섬 특훈처럼 기믹보다 먼저다', () => {
    const gimmicks = [
      { name: '기믹', actions: [{ kind: 'training' as const, stat: 'wit' as const }] },
    ];
    expect(advise([menu('power', 3)], {}, { gimmicks })).toMatchObject(TRAIN);
  });
  it('인자작도 같다', () => {
    expect(advise([menu('power', 3)], {}, { factorRun: true })).toMatchObject(TRAIN);
  });
});

describe('이번 훈련으로 특훈권이 버려지는 턴', () => {
  it('쌓을 서포트가 많아도 섬 특훈이 먼저다: 덱의 서포트가 모두 모여 우정도 오른다', () => {
    const p = advise([menu('power', 4, {}, 0)]);
    expect(p.pick).toMatchObject({ ...SPECIAL, builds: true });
    expect(p.alt).toMatchObject({ facts: { stat: 'power' } });
  });
  it('버리지 않으면서 우정을 쌓는 훈련이 있으면 그것부터다', () => {
    const p = advise([menu('speed', 4, {}, 0), menu('power', 2, {}, 12)]);
    expect(p).toMatchObject(TRAIN);
    expect(p.pick).toMatchObject({ facts: { stat: 'power' } });
  });
  it('파란 선을 넘어 완성까지 남은 양이 보이는 훈련도 특훈권을 버린다', () => {
    const plan = { gain: 80, left: 80, goal: 'plan' as const, evalTurns: 6, done: false };
    const over = menu('power', 3, { island: plan });
    const main = (goal: 'ticket' | 'plan') => ({
      islandMain: { left: 65, goal, done: false, raceGain: null },
    });
    // 다른 훈련이나 메인이 아직 파란 줄이면 이 훈련이 선을 넘는 것이다
    expect(advise([menu('wit', 0, {}, 5), over]).pick).toMatchObject({ ...SPECIAL, builds: true });
    expect(advise([over], main('ticket')).pick).toMatchObject({ ...SPECIAL, builds: true });
    // 메인이 분홍 줄이거나 파란 줄을 본 적이 없으면 이미 지났다: 특훈권을 그때 받았다
    const near = menu('power', 3, { island: { ...plan, left: 60 } });
    expect(advise([near], main('plan'))).toMatchObject(TRAIN);
    expect(advise([near])).toMatchObject(TRAIN);
  });
  it('버려지는지 모르는 훈련은 앞에 두지 않는다', () => {
    const unread = { gain: 60, left: null, goal: null, evalTurns: 6, done: false };
    const p = advise([menu('speed', 1), menu('power', 3, { island: unread })]);
    expect(p.pick).toMatchObject(SPECIAL);
  });
});

it('우정을 껐거나 데뷔한 뒤에는 바뀌지 않는다', () => {
  const off = advise([menu('power', 3, {}, 0)], {}, {}, ['bond']).pick;
  expect(off).toMatchObject(SPECIAL);
  expect(off).not.toHaveProperty('builds');
  expect(advise([menu('power', 3)], {}, {}, ['bond']).pick).toMatchObject(SPECIAL);
  for (const left of [0, 40]) {
    const later = { islandSpecial: { ...special, friends: 2 } };
    const p = advise([menu('power', 3, later, left)], { turn: 14, turnsLeft: 10 });
    expect(p.pick).toMatchObject(SPECIAL);
    expect(p.pick).not.toHaveProperty('builds');
  }
});
