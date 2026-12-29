/** 데뷔 전에는 우정을 많이 쌓는 훈련이 곧 버려질 섬 특훈보다 먼저(사용자 결정 2026-12-29) */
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
/** 쌓을 서포트가 bond명인 훈련. 이번 훈련으로 다음 특훈권에 닿는다(left 0) */
const menu = (
  selected: StatName,
  bond: number,
  x: Partial<TrainingMenuRead> = {},
  left = 0,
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
const TRAIN = { pick: { facts: { stat: 'power', bond: 3 } }, alt: { kind: 'special' } };

describe('데뷔 전의 우정 쌓기와 섬 특훈', () => {
  it('쌓을 서포트가 3명 이상이면 훈련이 추천, 섬 특훈이 대안이다. 특훈권이 버려진다고 적는다', () => {
    const p = advise([menu('speed', 1), menu('power', 3)]);
    expect(p).toMatchObject(TRAIN);
    expect(p.pick).toMatchObject({ ticket: true });
    expect(p.alt).toMatchObject({ why: 'expiring' });
  });
  it('이번 훈련으로 버려지지 않으면 그 말은 없다', () => {
    const p = advise([menu('power', 3, {}, 60)]);
    expect(p).toMatchObject(TRAIN);
    expect(p.pick).not.toHaveProperty('ticket');
  });
  it('2명까지면 섬 특훈이 먼저다', () => {
    expect(advise([menu('power', 2)])).toMatchObject({
      pick: { kind: 'special' },
      alt: { facts: { stat: 'power' } },
    });
  });
  it('섬 특훈에 우정이 3명 이상 모였으면 섬 특훈이 먼저다', () => {
    const at = (friends: number | null) =>
      advise([menu('power', 4, { islandSpecial: { ...special, friends } })]).pick;
    expect(at(3)).toMatchObject({ kind: 'special' });
    expect(at(2)).toMatchObject({ kind: 'training' });
    expect(at(null)).toMatchObject({ kind: 'training' });
  });
  it('실패율이 상한을 넘거나 못 읽은 훈련은 앞에 두지 않는다. 체력이 낮으면 0%여야 한다', () => {
    for (const failRate of [11, null])
      expect(advise([menu('power', 3, { failRate })]).pick).toMatchObject({ kind: 'special' });
    expect(advise([menu('power', 3, { failRate: 10 })])).toMatchObject(TRAIN);
    const tired = { energy: 40 };
    expect(advise([menu('power', 3, { failRate: 5 })], tired).pick?.kind).toBe('special');
    expect(advise([menu('power', 3)], tired)).toMatchObject(TRAIN);
  });
  it('훈련끼리의 순서는 그대로다', () => {
    expect(advise([menu('speed', 3), menu('power', 4)]).pick).toMatchObject({
      facts: { stat: 'power' },
    });
  });
  it('우정을 많이 쌓지 않는 훈련이 함께 앞서지 않는다', () => {
    const friend = menu('speed', 0, {
      partners: [{ type: 'speed', band: 'orange', bond: 85, hint: false, friendship: true }],
    });
    expect(advise([friend, menu('power', 3)])).toMatchObject(TRAIN);
    expect(advise([friend]).pick).toMatchObject({ kind: 'special' });
  });
  it('안 눌러 본 우정 훈련은 추천 옆에서 알린다', () => {
    const lit = STATS.map((s) => s === 'speed');
    const p = advise([menu('power', 3, { friendshipButtons: lit })]);
    expect(p).toMatchObject(TRAIN);
    expect(p.pick?.more).toBe('speed');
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
  it('우정을 껐거나 데뷔한 뒤에는 바뀌지 않는다', () => {
    expect(advise([menu('power', 3)], {}, {}, ['bond']).pick).toMatchObject({ kind: 'special' });
    const later = { ...special, friends: 2 };
    expect(
      advise([menu('power', 3, { islandSpecial: later })], { turn: 14, turnsLeft: 10 }).pick,
    ).toMatchObject({ kind: 'special' });
  });
  it('더 눌러 보라는 말은 늘지 않는다', () => {
    for (const bond of [2, 3]) expect(advise([menu('power', bond)]).pick?.more).toBeUndefined();
  });
});
