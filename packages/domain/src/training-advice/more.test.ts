/** 덜 눌러 본 훈련(T25 3단계): 추천을 뒤집을 수 있을 때만 하나 */
import { expect, it } from 'vitest';
import { replay, type StatName } from '../training/index.ts';
import { trainingAdvice, type AdviceInput, type TrainingMenuRead } from './index.ts';

const STATS: StatName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];
type Faces = NonNullable<TrainingMenuRead['partners']>;
const faces = (n: number, over: Partial<Faces[number]> = {}): Faces =>
  Array.from({ length: n }, () => ({
    type: 'guts' as const,
    bond: 20,
    band: 'blue' as const,
    hint: false,
    friendship: false,
    ...over,
  }));
const full = (n: number) => faces(n, { bond: 90, band: 'orange' });
const menu = (selected: StatName, x: Partial<TrainingMenuRead> = {}): TrainingMenuRead => ({
  selected,
  gains: STATS.map((s) => (s === selected ? 20 : 0)),
  skillPt: 5,
  failRate: 0,
  partners: [],
  friendshipButtons: STATS.map(() => false),
  hintButtons: STATS.map(() => false),
  ...x,
});
const lit = (...on: StatName[]) => STATS.map((s) => on.includes(s));
/** 스탯은 모두 300, 스태미나 목표가 가장 멀다 */
const plan = (
  menus: TrainingMenuRead[],
  x: Partial<AdviceInput> = {},
  turn = 20,
  off: Parameters<typeof trainingAdvice>[1] = new Set(),
) =>
  trainingAdvice(
    {
      state: replay([]),
      turn: {
        turn,
        turnsLeft: 5,
        stats: [300, 300, 300, 300, 300],
        skillPt: 0,
        mood: 'good',
        energy: 90,
      },
      scenarioId: 'ura',
      trainee: 't',
      runnerCardId: 't',
      targetStats: { speed: 1000, stamina: 1200, power: 900, guts: 400, wit: 800 },
      gradeOf: () => null,
      skills: null,
      tiers: null,
      events: null,
      menus,
      races: [],
      ...x,
    },
    off,
  );
const more = (...a: Parameters<typeof plan>) => plan(...a).pick?.more ?? null;

it('남은 서포트가 고르게 나뉘어도 추천보다 많으면 가장 모자란 스탯의 훈련 하나를 말한다', () => {
  // 여섯 가운데 하나도 안 나왔고 두 훈련이 남았다: 한 훈련에 3명
  const none = [menu('speed'), menu('stamina'), menu('guts')];
  expect(plan(none).pick).toMatchObject({ kind: 'training', facts: { bond: 0 } });
  expect(more(none)).toBe('power');
  // 추천이 이미 2명을 쌓으면 남은 4명이 나뉘어 2명씩이라 앞서지 못한다
  const two = [menu('speed', { partners: faces(2) }), menu('stamina'), menu('guts')];
  expect(more(two)).toBeNull();
  // 하나만 남았으면 4명이 모두 거기에 있을 수 있다
  expect(more([...two, menu('power')])).toBe('wit');
});

it('남은 서포트로는 뒤집을 수 없으면 말하지 않는다', () => {
  // 한두 개만 눌러 봤을 때는 남은 것이 여럿으로 나뉜다(TC-67)
  expect(more([menu('speed', { partners: faces(2) })])).toBeNull();
  expect(more([menu('speed', { partners: faces(2) }), menu('power')])).toBeNull();
  // 여섯 가운데 다섯을 보았다
  const seen = [menu('speed', { partners: faces(3) }), menu('power', { partners: full(2) })];
  expect(more([...seen, menu('stamina'), menu('guts')])).toBeNull();
  // 시나리오 인물은 덱의 서포트가 아니다
  const crowd = menu('power', { partners: faces(4, { type: 'none' }) });
  const rest = [menu('stamina'), menu('guts')];
  expect(more([menu('speed', { partners: faces(2) }), crowd, ...rest])).toBe('wit');
  // 쌓는 때가 지났으면 채우는 양만 남는다: 가장 모자란 스탯을 이미 눌러 봤으면 더 묻지 않는다
  expect(more([menu('speed'), menu('stamina')], {}, 45)).toBeNull();
  expect(more([menu('speed'), menu('power')], {}, 45)).toBe('stamina');
});

it('우정 훈련은 테두리가 없는 훈련으로 뒤집히지 않는다', () => {
  const friend = menu('speed', {
    partners: faces(1, { bond: 90, band: 'orange', friendship: true }),
    friendshipButtons: lit('speed'),
  });
  expect(plan([friend]).pick).toMatchObject({ facts: { friendship: true } });
  expect(more([friend])).toBeNull();
});

it('눌러 보기는 한 턴에 하나까지다: 추천이나 대안이 눌러 보기이면 붙이지 않는다', () => {
  const border = { friendshipButtons: lit('wit') };
  const p = plan([menu('speed', { partners: faces(2), ...border }), menu('power', border)]);
  expect([p.pick, p.alt].filter((c) => c?.kind === 'press')).toHaveLength(1);
  expect([p.pick?.more, p.alt?.more]).toEqual([undefined, undefined]);
  const unread = plan([menu('speed', { partners: faces(3), failRate: null }), menu('power')]);
  expect(unread.pick).toMatchObject({ kind: 'press', why: 'reread' });
  expect(unread.pick).not.toHaveProperty('more');
});

it('다섯을 다 눌러 봤거나, 훈련이 아닌 이유의 추천에는 붙이지 않는다', () => {
  expect(more(STATS.map((s) => menu(s, { partners: s === 'speed' ? faces(2) : [] })))).toBeNull();
  const tired = plan([menu('speed', { failRate: 20 })], {
    turn: {
      ...{ turnsLeft: 5, stats: [300, 300, 300, 300, 300], skillPt: 0 },
      turn: 20,
      mood: 'good',
      energy: 30,
    },
  });
  expect(tired.pick).toMatchObject({ kind: 'rest' });
  expect(tired.pick).not.toHaveProperty('more');
});

it('끈 종류의 까닭으로는 말하지 않는다', () => {
  const three = [menu('speed'), menu('stamina'), menu('guts')];
  expect(more(three)).toBe('power');
  expect(more(three, {}, 20, new Set(['bond']))).toBeNull();
  expect(more([menu('speed'), menu('power')], {}, 20, new Set(['bond']))).toBe('stamina');
  expect(more([menu('speed'), menu('power')], {}, 20, new Set(['bond', 'stats']))).toBeNull();
});

it('건설 계획을 채울 여유가 없으면 우정 훈련이어도 다른 훈련이 채울 수 있다', () => {
  const island = { gain: 30, left: 20, goal: 'plan' as const, evalTurns: 1, done: false };
  const friend = menu('speed', {
    partners: faces(1, { bond: 90, band: 'orange', friendship: true }),
    friendshipButtons: lit('speed'),
    island,
  });
  expect(more([friend], { scenarioId: 'mujinto' })).toBe('stamina');
  expect(
    more([{ ...friend, island: { ...island, left: 0 } }], { scenarioId: 'mujinto' }),
  ).toBeNull();
});

it('약해서 고른 레이스도 더 나은 훈련으로 뒤집힐 수 있다', () => {
  const races = [
    {
      id: '1',
      nameKo: 'G1',
      grade: 'G1',
      terrain: 'turf',
      distance: 1600,
      schedule: [{ year: 1, month: 10, half: 2 }],
    },
  ] as unknown as NonNullable<AdviceInput['races']>;
  const aptitudes = { turf: 7, dirt: 1, short: 5, mile: 7, middle: 6, long: 1 };
  const p = plan([menu('speed')], { races, aptitudes, scenarioId: 'mujinto' });
  expect(p.pick).toMatchObject({ kind: 'race', why: 'light', more: 'stamina' });
});

it('훈련 하나로 채울 수 없을 만큼 남은 건설 계획은 까닭이 아니다', () => {
  const friend = menu('speed', {
    partners: faces(1, { bond: 90, band: 'orange', friendship: true }),
    friendshipButtons: lit('speed'),
    island: { gain: 30, left: 200, goal: 'plan', evalTurns: 5, done: false },
  });
  expect(more([friend], { scenarioId: 'mujinto' })).toBeNull();
});

it('얼굴을 못 읽었으면 남은 서포트를 까닭으로 삼지 않고, 유형만 못 읽은 얼굴도 서포트로 센다', () => {
  const blind = [menu('speed'), menu('stamina')].map(({ partners: _, ...r }) => r);
  expect(plan(blind).pick).toMatchObject({ kind: 'training' });
  expect(more(blind)).toBeNull();
  const badges = menu('power', { partners: faces(2, { type: null }) });
  expect(
    more([menu('speed', { partners: faces(3) }), badges], {}, 20, new Set(['stats'])),
  ).toBeNull();
});

it('체력이 낮으면 지능 말고는 눌러 본 것만큼 실패한다고 보고, 뒤집을 수 없으면 말하지 않는다', () => {
  const turn = { turn: 20, turnsLeft: 5, stats: [300, 300, 300, 300, 300], skillPt: 0, energy: 30 };
  const wit = menu('wit', { partners: faces(2) });
  const tired = (menus: TrainingMenuRead[]) => plan(menus, { turn: { ...turn, mood: 'good' } });
  // 8%는 안전하지만, 체력이 낮으면 쌓기만으로는 0%인 훈련을 앞서지 못한다
  for (const menus of [
    [wit],
    [wit, menu('speed', { failRate: 38 })],
    [wit, menu('speed', { failRate: 8 })],
  ]) {
    const { pick } = tired(menus);
    expect(pick).toMatchObject({ kind: 'training', facts: { stat: 'wit' } });
    expect(pick).not.toHaveProperty('more');
  }
});

it('팬 수를 이유로 말하는 레이스도 훈련이 약해서 고른 것이면 같다', () => {
  const races = [
    {
      id: '1',
      nameKo: 'G1',
      grade: 'G1',
      terrain: 'turf',
      distance: 1600,
      schedule: [{ year: 2, month: 11, half: 1 }],
    },
  ] as unknown as NonNullable<AdviceInput['races']>;
  const aptitudes = { turf: 7, dirt: 1, short: 5, mile: 7, middle: 6, long: 1 };
  const p = plan([menu('speed')], { races, aptitudes, scenarioId: 'mujinto' }, 45);
  expect(p.pick).toMatchObject({ kind: 'race', why: 'fans', more: 'stamina' });
});

it('체력이 낮으면 건설 계획을 채울 훈련도 실패율이 낮은 것을 알 때만 눌러 보라고 한다(D439)', () => {
  const turn = { turn: 20, turnsLeft: 5, stats: [300, 300, 300, 300, 300], skillPt: 0, energy: 30 };
  const island = { gain: 30, left: 20, goal: 'plan' as const, evalTurns: 1, done: false };
  const wit = menu('wit', { partners: faces(2), island });
  const tired = (failRate: number | null) => {
    const menus = failRate == null ? [wit] : [wit, menu('speed', { failRate, island })];
    const { pick } = plan(menus, { turn: { ...turn, mood: 'good' }, scenarioId: 'mujinto' });
    expect(pick).toMatchObject({ kind: 'training', facts: { stat: 'wit' } });
    return pick?.more ?? null;
  };
  // 안 눌러 본 훈련의 실패율은 눌러 본 것만큼으로 본다. 지능만 눌러 봤으면 모른다
  expect(tired(38)).toBeNull();
  expect(tired(null)).toBeNull();
  expect(tired(8)).toBe('stamina');
});
