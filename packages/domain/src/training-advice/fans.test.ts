/** 레이스에 필요한 팬 수와 지금 팬 수(T25 1단계) */
import { describe, expect, it } from 'vitest';
import type { HudGoal } from '@uma/schema/capture';
import { replay, type StatName, type TrainingEntry } from '../training/index.ts';
import { goalFans, knownFans, trainingAdvice, turnActions, type AdviceInput } from './index.ts';

const STATS: StatName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];
const DATES = [
  ['주니어급 9월 후반', 18],
  ['주니어급 10월 전반', 19],
  ['주니어급 10월 후반', 20],
] as const;
const collect = (n: number, x: Partial<HudGoal> = {}): HudGoal => ({
  text: `팬을 ${n}명 모은다`,
  status: 'short',
  fansLeft: null,
  ...x,
});
type Races = NonNullable<AdviceInput['races']>;
const race = (id: string, grade: string, fansNeeded?: number) => ({
  id,
  nameKo: id,
  grade,
  terrain: 'turf',
  distance: 1600,
  schedule: [{ year: 1, month: 10, half: 2 }],
  ...(fansNeeded == null ? {} : { fansNeeded }),
});
const RACES = [race('큰 레이스', 'G1', 4000), race('작은 레이스', 'OP', 350)] as unknown as Races;

/** 턴 18~20의 목표 칸을 차례로 읽은 뒤, 턴 20. 눌러 본 훈련은 약하다 */
const input = (goals: (HudGoal | null)[], x: Partial<AdviceInput> = {}): AdviceInput => {
  const log = goals.map((goal, k): TrainingEntry => ({
    kind: 'hud',
    key: `c:${k}`,
    seq: k,
    at: k,
    dateText: DATES[k]![0],
    turnsLeft: 10 - k,
    stats: STATS.map(() => 200 + k),
    skillPt: 100,
    moodText: '최상',
    energy: 90,
    ...(goal ? { goal } : {}),
  }));
  const state = replay(log);
  return {
    state,
    turn: state.turns.at(-1)!,
    scenarioId: 'mujinto',
    trainee: 't',
    runnerCardId: null,
    targetStats: null,
    gradeOf: () => null,
    skills: null,
    tiers: null,
    events: null,
    menus: [
      {
        selected: 'speed',
        gains: [10, 0, 0, 0, 0],
        skillPt: 5,
        failRate: 0,
        partners: [],
        friendshipButtons: STATS.map(() => false),
        hintButtons: STATS.map(() => false),
      },
    ],
    races: RACES,
    aptitudes: { turf: 7, dirt: 1, short: 5, mile: 7, middle: 6, long: 1 },
    ...x,
  };
};
const fans = (...a: Parameters<typeof input>) => knownFans(input(...a));

it('목표의 글에서 팬 수를 읽는다', () => {
  expect(goalFans('팬을 5000명 모은다')).toBe(5000);
  expect(goalFans('팬을 10,000명 모은다')).toBe(10_000);
  for (const x of ['킨코상에서 3착 이내', '주니어급 데뷔전에 출전', '팬을 명 모은다', null])
    expect(goalFans(x)).toBeNull();
});

describe('지금 팬 수', () => {
  it('목표에서 모자란 수를 빼면 그 턴에만 정확하고, 다음 턴부터는 적어도 그만큼이다', () => {
    const short = collect(5000, { fansLeft: 3752 });
    expect(fans([null, null, short])).toEqual({ fans: 1248, exact: true });
    expect(fans([null, short, null])).toEqual({ fans: 1248, exact: false });
  });
  it('목표를 채웠으면 적어도 그만큼이고, 더 큰 것이 남는다', () => {
    expect(fans([collect(5000, { status: 'done' }), null, null])).toEqual({
      fans: 5000,
      exact: false,
    });
    const later = collect(9000, { fansLeft: 1000 });
    expect(fans([collect(5000, { status: 'done' }), null, later])).toEqual({
      fans: 8000,
      exact: true,
    });
  });
  it('출전 조건을 달성한 목표 레이스에 필요한 팬 수는 채웠다', () => {
    const entry: HudGoal = { text: '큰 레이스에서 3착 이내', status: 'entry', fansLeft: null };
    expect(fans([null, null, entry])).toEqual({ fans: 4000, exact: false });
    expect(fans([null, null, { ...entry, text: '모르는 레이스에서 1착' }])).toBeNull();
  });
  it('서로 맞지 않는 값은 믿지 않는다', () => {
    // 육성마의 목표와 다르게 읽었다(5000 → 50000, 500)
    const fanGoals = [{ turn: 28, fans: 5000 }];
    expect(fans([null, null, collect(50_000, { fansLeft: 3752 })], { fanGoals })).toBeNull();
    expect(fans([null, null, collect(500, { fansLeft: 300 })])).toBeNull();
    expect(fans([null, null, collect(3000, { fansLeft: 3752 })])).toBeNull();
    const done = collect(5000, { status: 'done' });
    expect(fans([done, null, collect(5000, { fansLeft: 100 })])).toBeNull();
    // 레이스 목표의 `앞으로 n명`은 무엇에서 모자란지 확인하지 못했다
    const near: HudGoal = { text: '큰 레이스에서 1착', status: 'short', fansLeft: 100 };
    expect(fans([null, null, near])).toBeNull();
  });
  it('육성마의 팬 수 목표: 글자를 못 읽었으면 그 턴의 목표를 쓰고, 지난 목표는 채운 것이다', () => {
    const unread = collect(0, { text: null, fansLeft: 1000 });
    // 턴 20, 남은 턴 8
    expect(fans([null, null, unread], { fanGoals: [{ turn: 28, fans: 5000 }] })).toEqual({
      fans: 4000,
      exact: true,
    });
    expect(fans([null, null, unread], { fanGoals: [{ turn: 27, fans: 5000 }] })).toBeNull();
    expect(fans([null, null, null], { fanGoals: [{ turn: 19, fans: 3000 }] })).toEqual({
      fans: 3000,
      exact: false,
    });
    expect(fans([null, null, null], { fanGoals: [{ turn: 20, fans: 3000 }] })).toBeNull();
  });
});

describe('레이스 추천', () => {
  const pick = (...a: Parameters<typeof input>) => trainingAdvice(input(...a)).pick;
  it('지금 팬 수를 모르면 추천하되 필요한 팬 수를 함께 낸다', () => {
    expect(pick([null, null, null])).toMatchObject({
      kind: 'race',
      names: ['큰 레이스', '작은 레이스'],
      needs: [4000, 350],
    });
  });
  it('넉넉한 것이 확실하면 붙이지 않는다', () => {
    const half = pick([collect(3000, { status: 'done' }), null, null]);
    expect(half).toMatchObject({ kind: 'race', needs: [4000, null] });
    const enough = pick([collect(5000, { status: 'done' }), null, null]);
    expect(enough).toMatchObject({ kind: 'race', names: ['큰 레이스', '작은 레이스'] });
    expect(enough).not.toHaveProperty('needs');
  });
  it('모자란 것이 확실한 레이스는 추천에서도 할 수 있는 행동에서도 뺀다', () => {
    const goals = [null, null, collect(5000, { fansLeft: 3752 })];
    const p = pick(goals);
    expect(p).toMatchObject({ kind: 'race', names: ['작은 레이스'] });
    expect(p).not.toHaveProperty('needs');
    const names = turnActions(input(goals), new Set()).flatMap((a) =>
      a.kind === 'race' ? (a.race?.nameKo ?? []) : [],
    );
    expect(names).toEqual(['작은 레이스']);
    const only = trainingAdvice(input(goals, { races: RACES.slice(0, 1) }));
    expect([only.pick, only.alt].filter((c) => c?.kind === 'race')).toEqual([]);
  });
  it('이미 넘긴 팬 수 기준은 레이스의 이유가 아니다(D421)', () => {
    const races = [
      { ...race('레이스', 'G1'), schedule: [{ year: 2, month: 9, half: 2 }] },
    ] as unknown as Races;
    // 지난 턴의 팬 수 목표는 채운 것이다: 적어도 그만큼을 안다
    const milestone = (known: number | null) => {
      const i = input([null], {
        scenarioId: 'aoharu',
        races,
        runnerCardId: 't',
        targetStats: { speed: 1200, stamina: 1200, power: 1200, guts: null, wit: null },
      });
      const [speed] = i.menus!;
      const { pick, alt } = trainingAdvice({
        ...i,
        // 약한 훈련 둘: 추천은 훈련, 레이스는 대안이다
        menus: [speed!, { ...speed!, selected: 'power', gains: [0, 0, 8, 0, 0] }],
        turn: { ...i.turn!, turn: 42, turnsLeft: 5 },
        ...(known ? { fanGoals: [{ turn: 40, fans: known }] } : {}),
      });
      const c = [pick, alt].find((x) => x?.kind === 'race');
      return c?.kind === 'race' && c.why === 'fans' ? c.milestone : null;
    };
    expect(milestone(null)).toEqual({ turn: 51, fans: 60_000 });
    expect(milestone(50_000)).toEqual({ turn: 51, fans: 60_000 });
    expect(milestone(60_000)).toEqual({ turn: 55, fans: 70_000 });
    expect(milestone(80_000)).toEqual({ turn: 72, fans: 120_000 });
    expect(milestone(120_000)).toBeNull();
  });
  it('시니어 4월 기준에만 이사장 우정을 더한다. 아오하루는 우정이 필요 없다(B10a)', () => {
    const races = [
      { ...race('레이스', 'G1'), schedule: [{ year: 2, month: 9, half: 2 }] },
    ] as unknown as Races;
    const milestone = (scenarioId: string, fans: number, band: 'blue' | 'green' | null) => {
      const i = input([null], {
        scenarioId,
        races,
        runnerCardId: 't',
        targetStats: { speed: 1200, stamina: 1200, power: 1200, guts: null, wit: null },
      });
      const [speed] = i.menus!;
      const { pick, alt } = trainingAdvice({
        ...i,
        state: {
          ...i.state,
          menus: band
            ? { 40: [{ ...speed!, gains: [...speed!.gains], director: [{ bond: null, band }] }] }
            : {},
        },
        menus: [speed!, { ...speed!, selected: 'power', gains: [0, 0, 8, 0, 0] }],
        turn: { ...i.turn!, turn: 42, turnsLeft: 5 },
        fanGoals: [{ turn: 40, fans }],
      });
      const c = [pick, alt].find((x) => x?.kind === 'race');
      return c?.kind === 'race' && c.why === 'fans' ? c.milestone : null;
    };
    const april = { turn: 55, fans: 70_000 };
    for (const id of ['grand-live', 'mecha', 'uaf', 'daihoshoku']) {
      expect(milestone(id, 60_000, null), id).toEqual(april);
      expect(milestone(id, 60_000, 'blue'), id).toEqual({ ...april, director: 'short' });
      expect(milestone(id, 60_000, 'green'), id).toEqual({ ...april, director: 'met' });
    }
    expect(milestone('aoharu', 60_000, 'green')).toEqual(april);
    expect(milestone('mecha', 50_000, 'green')).toEqual({ turn: 51, fans: 60_000 });
    expect(milestone('mecha', 80_000, 'green')).toEqual({ turn: 72, fans: 120_000 });
  });
  it('필요한 팬 수를 모르는 레이스는 전과 같다', () => {
    const races = [race('자료에 없음', 'G1')] as unknown as Races;
    const p = pick([null, null, collect(5000, { fansLeft: 3752 })], { races });
    expect(p).toMatchObject({ kind: 'race', names: ['자료에 없음'] });
    expect(p).not.toHaveProperty('needs');
  });
  it('이번에 나가지 않으면 못 나갈 뒤의 레이스는 남은 기회로 세지 않는다', () => {
    const later = {
      ...race('뒤의 레이스', 'G1', 4000),
      schedule: [{ year: 1, month: 11, half: 1 }],
    };
    const races = [RACES[1], later] as unknown as Races;
    const short = [null, null, collect(5000, { fansLeft: 3752 })];
    expect(pick(short, { races })).toMatchObject({ why: 'goal', last: true });
    const unsure = [null, null, collect(5000, { fansLeft: null })];
    const p = trainingAdvice(input(unsure, { races }));
    expect([p.pick, p.alt].find((c) => c?.kind === 'race')).toMatchObject({ last: false });
  });
  it('출주표의 레이스는 모자라도 추천이고, 확실히 모자랄 때만 알린다', () => {
    const entered = (goal: HudGoal | null) => {
      const i = input([null, null, goal]);
      const entries = [{ turn: 20, raceId: '큰 레이스' }] as AdviceInput['state']['entries'];
      return trainingAdvice({ ...i, state: { ...i.state, entries } }).pick;
    };
    expect(entered(collect(5000, { fansLeft: 3752 }))).toMatchObject({
      why: 'entry',
      fansShort: 4000,
    });
    for (const goal of [null, collect(5000, { status: 'done' })]) {
      expect(entered(goal)).toMatchObject({ why: 'entry' });
      expect(entered(goal)).not.toHaveProperty('fansShort');
    }
  });
});
