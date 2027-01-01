/** 무인도의 우정 쌓기 먼저(사용자 결정 2026-12-31): 데뷔 전에는 늘, 데뷔 뒤 주니어에는 우정 1명인 훈련보다 */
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
const face = (x: Partial<TrainingPartner> = {}): TrainingPartner => ({
  type: 'wit',
  band: 'blue',
  bond: 30,
  hint: false,
  friendship: false,
  ...x,
});
const friend = face({ type: 'speed', band: 'orange', bond: 85, friendship: true });
/** friends = 우정 훈련을 켜는 서포트, bond = 쌓을 서포트 */
const menu = (
  selected: StatName,
  friends: number,
  bond: number,
  x: Partial<TrainingMenuRead> = {},
): TrainingMenuRead => ({
  selected,
  gains: STATS.map((s) => (s === selected ? 12 : 0)),
  skillPt: 5,
  failRate: 0,
  partners: [
    ...Array.from({ length: friends }, () => friend),
    ...Array.from({ length: bond }, () => face()),
  ],
  hintButtons: STATS.map(() => false),
  ...x,
});
const advise = (
  menus: TrainingMenuRead[],
  t: Partial<AdviceTurn> = {},
  x: Partial<AdviceInput> = {},
  off: AdviceGroup[] = [],
) => {
  const lit = STATS.map((s) =>
    menus.some((r) => r.selected === s && !!r.partners?.some((p) => p.friendship)),
  );
  return trainingAdvice(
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
      menus: menus.map((r) => ({ friendshipButtons: lit, ...r })),
      ...x,
    },
    new Set(off),
  );
};
type P = ReturnType<typeof advise>;
const stats = ({ pick, alt }: P) =>
  [pick, alt].map((c) => (c?.kind === 'training' ? c.facts.stat : (c?.kind ?? null)));

describe('데뷔 전', () => {
  it('쌓을 서포트가 2명 이상이면 우정 훈련의 인원과 관계없이 먼저고, 밀린 우정 훈련은 대안이다', () => {
    for (const friends of [1, 2, 3]) {
      const p = advise([menu('speed', friends, 0), menu('power', 0, 2)]);
      expect(stats(p)).toEqual(['power', 'speed']);
      expect(p.alt).toMatchObject({ versus: { better: 'friendship', worse: 'bond' } });
    }
    // 다른 쌓는 훈련이 더 있어도 대안은 밀린 우정 훈련이다
    const three = [menu('speed', 1, 0), menu('power', 0, 3), menu('guts', 0, 2, { skillPt: 30 })];
    expect(stats(advise(three))).toEqual(['power', 'speed']);
  });
  it('쌓을 서포트가 1명이면 우정 훈련이 먼저고, 인원이 같으면 우정 훈련이 뜬 쪽이다', () => {
    expect(stats(advise([menu('speed', 1, 0), menu('power', 0, 1)]))[0]).toBe('speed');
    expect(stats(advise([menu('speed', 1, 2), menu('power', 0, 2)]))[0]).toBe('speed');
    expect(stats(advise([menu('speed', 1, 2), menu('power', 0, 3)]))).toEqual(['power', 'speed']);
  });
  it('실패율과 건설 계획의 마지막 기회는 그 앞이다', () => {
    const risky = menu('power', 0, 3, { failRate: 16 });
    expect(stats(advise([menu('speed', 1, 0), risky]))[0]).toBe('speed');
    const island = (left: number) => ({
      gain: 60,
      left,
      goal: 'plan' as const,
      evalTurns: 1,
      done: false,
    });
    const plan = [
      menu('speed', 1, 0, { island: island(0) }),
      menu('power', 0, 3, { island: island(30) }),
    ];
    expect(stats(advise(plan))[0]).toBe('speed');
  });
  it('안 눌러 본 우정 훈련보다도 먼저고, 그 훈련은 대안에 남는다', () => {
    const lit = { friendshipButtons: STATS.map((s) => s === 'speed') };
    const { pick, alt } = advise([menu('power', 0, 2, lit)]);
    expect(pick).toMatchObject({ kind: 'training', facts: { stat: 'power' } });
    expect(alt).toMatchObject({ kind: 'press', why: 'friendship', stats: ['speed'] });
  });
  it('인자작은 힌트가 그대로 먼저고, 우정 훈련과 쌓기의 앞뒤만 바뀐다', () => {
    const factor = { factorRun: true };
    const menus = [menu('speed', 1, 0), menu('power', 0, 2)];
    expect(stats(advise(menus, {}, factor))).toEqual(['power', 'speed']);
    const missing = [
      {
        skillId: 'k',
        cards: [],
        training: true,
        event: false,
        gone: false,
        planned: false,
        grade: null,
      },
    ];
    const hinted = menu('wit', 0, 0, {
      hintButtons: STATS.map((s) => s === 'wit'),
      partners: [face({ band: 'orange', bond: 90, hint: true })],
    });
    const state = replay([{ kind: 'deck', key: 'd', seq: 1, at: 0, deck: { supports: ['s'] } }]);
    const skills = { byId: () => ({ id: 'k', name: '스킬' }), match: () => null } as never;
    const support = () => ({ type: 'wit', hintSkills: ['k'] });
    const marks = { hintButtons: STATS.map((s) => s === 'wit') };
    const p = advise(
      [{ ...menus[1]!, ...marks }, hinted],
      {},
      { ...factor, missing, state, skills, support },
    );
    expect(stats(p)[0]).toBe('wit');
  });
});

describe('데뷔 뒤 주니어(본육성)', () => {
  const junior = { turn: 18 };
  it('우정 1명인 훈련보다 쌓기 2명이 먼저고, 우정 2명이면 우정 훈련이 먼저다', () => {
    const at = (friends: number, bond: number, turn = 18) =>
      stats(advise([menu('speed', friends, 0), menu('power', 0, bond)], { turn }));
    for (const turn of [13, 18, 24]) {
      expect(at(1, 2, turn)).toEqual(['power', 'speed']);
      expect(at(2, 4, turn)[0]).toBe('speed');
      expect(at(1, 1, turn)[0]).toBe('speed');
    }
  });
  it('우정 1명인 훈련에도 쌓을 서포트가 있으면 쌓을 인원으로 견주고, 같으면 우정 훈련이다', () => {
    const at = (own: number, other: number) =>
      stats(advise([menu('speed', 1, own), menu('power', 0, other)], junior))[0];
    expect(at(2, 2)).toBe('speed');
    expect(at(2, 3)).toBe('power');
    expect(at(3, 2)).toBe('speed');
  });
  it('우정 훈련이 몇 명인지 모르면 지금의 순서다', () => {
    const more = [friend, face({ type: 'speed', band: null, bond: null, friendship: null })];
    for (const partners of [more, undefined]) {
      const hot = menu('speed', 1, 0, { friendshipButtons: STATS.map((s) => s === 'speed') });
      const { partners: _, ...rest } = hot;
      const read = partners ? { ...hot, partners } : rest;
      expect(stats(advise([read, menu('power', 0, 3)], junior))[0]).toBe('speed');
    }
    // 안 눌러 본 우정 훈련도 인원을 모른다
    const lit = { friendshipButtons: STATS.map((s) => s === 'speed') };
    expect(advise([menu('power', 0, 3, lit)], junior).pick).toMatchObject({
      kind: 'press',
      why: 'friendship',
    });
  });
  it('우정 쌓기가 먼저인 턴에는 약한 훈련 대신 레이스를 추천하지 않고, 밀린 우정 훈련이 대안이다', () => {
    const races = [
      {
        id: '1',
        nameKo: '가',
        grade: 'G3',
        terrain: 'turf',
        distance: 1600,
        schedule: [{ year: 1, month: 9, half: 2 }],
      },
    ] as unknown as NonNullable<AdviceInput['races']>;
    const aptitudes = { turf: 7, dirt: 1, short: 5, mile: 7, middle: 6, long: 1 };
    const x = { races, aptitudes };
    expect(stats(advise([menu('speed', 1, 0)], junior, x))).toEqual(['race', 'speed']);
    expect(stats(advise([menu('speed', 1, 0), menu('power', 0, 2)], junior, x))).toEqual([
      'power',
      'speed',
    ]);
  });
  it('크게 오르는 훈련(G8)은 우정 쌓기를 밀어내지 않는다', () => {
    const big = menu('wit', 0, 0, { gains: [0, 0, 0, 0, 60], skillPt: 20 });
    const [hot, build] = [menu('speed', 1, 0), menu('power', 0, 2)];
    expect(advise([hot, big], junior).pick).toMatchObject({ facts: { stat: 'wit' }, over: {} });
    expect(stats(advise([hot, build, big], junior))).toEqual(['power', 'speed']);
    // 우정 1명에 쌓을 서포트도 있으면 쌓기가 이유라 그대로다
    expect(stats(advise([menu('speed', 1, 2), big], junior))[0]).toBe('speed');
  });
});

it('클래식, 인자작의 데뷔 뒤, 다른 시나리오, 시나리오 추천을 끈 때는 그대로다', () => {
  const menus = [menu('speed', 1, 0), menu('power', 0, 3)];
  expect(stats(advise(menus, { turn: 25 }))[0]).toBe('speed');
  expect(stats(advise(menus, { turn: 18 }, { factorRun: true }))[0]).toBe('speed');
  for (const turn of [6, 18]) {
    expect(stats(advise(menus, { turn }, { scenarioId: 'ura' }))[0]).toBe('speed');
    expect(stats(advise(menus, { turn }, {}, ['scenario']))[0]).toBe('speed');
  }
});

describe('섬 특훈으로 우정 훈련이 열릴 때(데뷔 전)', () => {
  const special = { state: 'ready' as const, friends: 0 as number | null, hint: false };
  /** left = 이 훈련 뒤에 다음 특훈권까지 남는 양 */
  const island = (left: number) => ({
    gain: 60,
    left,
    goal: 'ticket' as const,
    evalTurns: 9,
    done: false,
  });
  const near = (bond: number | null, x: Partial<TrainingPartner> = {}) =>
    face({ type: 'speed', band: 'green', bond, ...x });
  const at = (
    p: TrainingPartner,
    x: Partial<AdviceInput> = {},
    left = 40,
    t: Partial<AdviceTurn> = {},
  ) =>
    advise(
      [
        menu('power', 0, 0, {
          partners: [p, face()],
          island: island(left),
          islandSpecial: special,
        }),
      ],
      t,
      { usedFriendship: false, ...x },
    );
  const OPENS = { kind: 'special', opens: true };

  it('다음 특훈권이 곧 나오면 다음 턴에 써도 되는 때에도 섬 특훈이 먼저고, 쌓는 훈련은 대안이다', () => {
    const p = at(near(78));
    expect(p.pick).toMatchObject({ ...OPENS, why: 'expiring' });
    expect(stats(p)[1]).toBe('power');
    // 조건이 맞지 않으면 전과 같다: 훈련부터, 섬 특훈은 다음 턴
    expect(at(near(70)).pick).toMatchObject({ kind: 'training', later: true });
  });
  it('특훈권이 아직 급하지 않아도 먼저다', () => {
    const p = at(near(78), {}, 300);
    expect(p.pick).toMatchObject({ kind: 'special', why: 'opens' });
    expect(stats(p)[1]).toBe('power');
    expect(at(near(70), {}, 300).pick).toMatchObject({ kind: 'training' });
    expect(at(near(70), {}, 300).alt?.kind).not.toBe('special');
  });
  it('오차를 빼고도 넘을 때만이고, 이미 켤 수 있거나 모르는 얼굴, 친구·그룹은 세지 않는다', () => {
    expect(at(near(77)).pick).toMatchObject(OPENS);
    const not = [
      near(76),
      near(null),
      near(85, { band: 'orange' }),
      near(78, { band: null }),
      near(78, { friendship: true }),
      near(78, { type: null }),
      near(78, { type: 'friend' }),
      near(78, { type: 'group' }),
      near(78, { type: 'none' }),
    ];
    for (const p of not) expect(at(p).pick).not.toMatchObject({ opens: true });
  });
  it('데뷔 전에 우정 훈련을 했거나 했는지 모르면 앞세우지 않는다', () => {
    for (const usedFriendship of [true, null])
      expect(at(near(78), { usedFriendship }).pick).toMatchObject({
        kind: 'training',
        later: true,
      });
  });
  it('이번 훈련으로 버려지는 때의 이유는 그대로다', () => {
    expect(at(near(78), {}, 0).pick).toMatchObject({ kind: 'special', builds: true });
  });
  it('데뷔 뒤, 우정을 껐거나 특훈권이 없으면 말하지 않는다', () => {
    expect(at(near(78), {}, 300, { turn: 14 }).pick?.kind).toBe('training');
    const menus = [
      menu('power', 0, 0, {
        partners: [near(78), face()],
        island: island(300),
        islandSpecial: special,
      }),
    ];
    const x = { usedFriendship: false };
    expect(advise(menus, {}, x, ['bond']).pick).toBeNull();
    const none = { ...special, state: 'none' as const, friends: null };
    const without = menus.map((r) => ({ ...r, islandSpecial: none }));
    expect(advise(without, {}, x).pick?.kind).toBe('training');
  });
});
