/** APK 163 점검(D495, D499)과 사용자가 바꾼 규칙(B16): 실패율 15%, 레이스 적성 B, 약한 훈련 대신 레이스 */
import { describe, expect, it } from 'vitest';
import type { Race } from '@uma/schema/data';
import type { BudgetSkills } from '../budget/index.ts';
import {
  buildSkillDictionary,
  replay,
  type StatName,
  type TrainingEntry,
} from '../training/index.ts';
import { RACE_APTITUDE, SAFE_FAIL } from './limits.ts';
import {
  trainingAdvice,
  type AdviceGroup,
  type AdviceInput,
  type AdviceTurn,
  type TrainingMenuRead,
  type TurnChoice,
} from './index.ts';

const STATS: StatName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];
type Face = NonNullable<TrainingMenuRead['partners']>[number];
const face = (type: StatName, friendship: boolean): Face => ({
  type,
  bond: friendship ? 90 : 30,
  band: friendship ? 'orange' : 'blue',
  hint: false,
  friendship,
});
/** friends = 우정 훈련을 켠 서포트, bond = 쌓을 서포트 */
const press = (
  selected: StatName,
  friends: number,
  { bond = 0, ...x }: Partial<TrainingMenuRead> & { bond?: number } = {},
): TrainingMenuRead => ({
  selected,
  gains: STATS.map((s) => (s === selected ? 10 : 0)),
  skillPt: 5,
  failRate: 0,
  partners: [
    ...Array.from({ length: friends }, () => face(selected, true)),
    ...Array.from({ length: bond }, () => face('guts', false)),
  ],
  friendshipButtons: STATS.map((s) => s === selected && friends > 0),
  hintButtons: STATS.map(() => false),
  ...x,
});
const MILE = {
  id: '1',
  nameKo: '마일',
  grade: 'G3',
  terrain: 'turf',
  distance: 1600,
  schedule: Array.from({ length: 72 }, (_, k) => ({
    year: Math.floor(k / 24) + 1,
    month: Math.floor((k % 24) / 2) + 1,
    half: (k % 2) + 1,
  })),
} as unknown as Race;
const MILER = { turf: 7, dirt: 1, short: 5, mile: 7, middle: 6, long: 1 };
const input = (
  t: Partial<AdviceTurn>,
  menus: TrainingMenuRead[],
  x: Partial<AdviceInput> = {},
): AdviceInput => ({
  state: replay([]),
  turn: {
    turn: 30,
    turnsLeft: 5,
    stats: [300, 300, 300, 300, 300],
    skillPt: 0,
    mood: 'good',
    energy: 90,
    ...t,
  },
  scenarioId: 'mujinto',
  trainee: 't',
  runnerCardId: 't',
  targetStats: { speed: 1200, stamina: 1200, power: 1200, guts: null, wit: 1200 },
  gradeOf: () => null,
  skills: null,
  tiers: null,
  events: null,
  menus,
  races: [MILE],
  aptitudes: MILER,
  ...x,
});
const short = (c: TurnChoice | null) =>
  !c
    ? '-'
    : c.kind === 'training'
      ? c.facts.stat
      : c.kind === 'press'
        ? `press:${c.stats.join(',')}`
        : `${c.kind}:${c.why}`;
const plan = (i: AdviceInput, ...off: AdviceGroup[]) => {
  const { pick, alt } = trainingAdvice(i, new Set(off));
  return `${short(pick)} / ${short(alt)}`;
};

describe('파이널즈의 실패율(D495)', () => {
  const FINAL = { turn: 73, turnsLeft: 1, energy: 36 };
  const risky = press('power', 1, { failRate: 22 });
  /** 상한에 닿은 칸의 +0을 못 읽음(D496): 채우는 양을 모른다 */
  const unread = press('wit', 0, { gains: [0, null, 0, 0, 9] });

  it('73턴 체력 36, 파워 우정 22%, 지능 0%(채우는 양 모름): 위험한 훈련 대신 쉰다', () => {
    const i = input(FINAL, [risky, unread]);
    expect(plan(i)).toBe('rest:energy / -');
    expect(plan(input(FINAL, [press('power', 1, { failRate: 16 }), unread]))).toBe(
      'rest:energy / -',
    );
    // 휴식이 있는 다른 시나리오, 목표 스탯을 모를 때
    expect(plan({ ...i, scenarioId: 'ura' })).toBe('rest:energy / -');
    expect(plan({ ...i, targetStats: null })).toBe('rest:energy / -');
  });
  it('0%이고 이유가 있는 훈련은 휴식보다 먼저다. 15% 이하인 우정 훈련도 그렇다', () => {
    expect(plan(input(FINAL, [risky, press('wit', 0)]))).toBe('wit / rest:energy');
    expect(plan(input(FINAL, [press('power', 1, { failRate: 15 }), unread]))).toBe(
      'power / rest:energy',
    );
  });
  it('무인도의 파이널즈는 섬 합숙이라 외출이 없다: 의욕이 낮아도 휴식이다', () => {
    const at = (t: Partial<AdviceTurn>, x: Partial<AdviceInput> = {}) =>
      plan(input({ ...FINAL, ...t }, [press('wit', 1)], x));
    for (const mood of ['bad', 'worst'] as const)
      expect(at({ energy: 80, mood })).toBe('rest:mood / wit');
    expect(at({ energy: null, mood: 'bad' })).toBe('rest:mood / wit');
    // 시나리오 추천을 꺼도 할 수 없는 행동은 내지 않는다
    for (const turn of [73, 75, 78])
      for (const energy of [null, 20, 36, 60, 90])
        for (const mood of ['worst', 'bad', 'good', null] as const)
          for (const factorRun of [false, true])
            for (const off of [[], ['scenario'], ['bond']] as AdviceGroup[][])
              for (const menus of [[], [risky], [risky, unread], [press('wit', 1)]])
                expect(
                  plan(input({ turn, turnsLeft: 1, energy, mood }, menus, { factorRun }), ...off),
                ).not.toContain('outing');
    // 파이널즈 바로 앞 턴과 다른 시나리오의 파이널즈에는 외출이 있다
    expect(at({ turn: 71, turnsLeft: 2, energy: 80, mood: 'bad' })).toMatch(/^outing:low \//);
    for (const scenarioId of ['ura', 'legends', null])
      expect(at({ energy: 80, mood: 'bad' }, { scenarioId })).toBe('outing:low / wit');
  });
  it('레이스 날에는 말하지 않고, 레이스는 없다', () => {
    expect(plan(input({ ...FINAL, turnsLeft: 0 }, [risky]))).toBe('- / -');
    expect(plan(input({ ...FINAL, energy: 80 }, [press('wit', 1)]))).toBe('wit / -');
  });
  it('어느 체력과 시나리오에서도 상한을 넘는 훈련은 추천도 대안도 아니다', () => {
    const shown: string[] = [];
    for (const scenarioId of ['mujinto', 'ura', 'larc', 'climax', null])
      for (const turn of [20, 30, 45, 58, 73, 75])
        for (const energy of [null, 20, 36, 60, 90])
          for (const off of [[], ['condition'], ['race']] as AdviceGroup[][])
            for (const factorRun of [false, true])
              for (const menus of [[risky], [risky, unread], [risky, press('wit', 0)]]) {
                const i = input({ turn, energy }, menus, { scenarioId, factorRun });
                if (plan(i, ...off).includes('power'))
                  shown.push(`${scenarioId} ${turn} ${energy} ${off} ${factorRun}`);
              }
    expect(shown).toEqual([]);
  });
});

describe('위험한 훈련은 스킬 Pt만 이유인 안전한 훈련보다 뒤다(D495)', () => {
  const dict = buildSkillDictionary([{ id: 'k', name: '핵심', cost: 2000 }]);
  const tiers = {
    byId: dict.byId,
    lower: () => [],
    family: (id: string) => [id],
  } as unknown as BudgetSkills;
  const hint = {
    key: 'h',
    seq: 1,
    at: 1,
    kind: 'set-hint',
    skillId: 'k',
    hintLv: 1,
  } as TrainingEntry;
  const need = {
    state: replay([hint], { skills: dict, tiers }),
    skills: dict,
    tiers,
    gradeOf: () => 'core' as const,
    // 채울 스탯이 없다
    targetStats: { speed: 100, stamina: 100, power: 100, guts: 100, wit: 100 },
    races: [],
  };
  const risky = press('power', 1, { failRate: 22, skillPt: 9 });
  const safe = press('wit', 0, { skillPt: 8 });
  it('추천은 안전한 지능이다. 안 눌러 본 우정 훈련은 그보다 먼저 본다', () => {
    for (const turn of [45, 73])
      expect(plan(input({ turn, turnsLeft: 1, energy: 60 }, [risky, safe], need))).toBe('wit / -');
    const lit = { friendshipButtons: [false, true, true, false, false] };
    const menus = [
      { ...risky, ...lit },
      { ...safe, ...lit },
    ];
    expect(plan(input({ turn: 45, energy: 60 }, menus, need))).toBe('press:stamina / wit');
  });
});

describe('실패율 안전선 15%(B16)', () => {
  it('체력이 낮아도 15%까지의 우정 훈련은 휴식보다 먼저다. 16%부터는 아니다', () => {
    expect(SAFE_FAIL).toBe(15);
    const at = (failRate: number, t: Partial<AdviceTurn> = {}) =>
      plan(input({ energy: 40, ...t }, [press('speed', 1, { failRate })]));
    expect(at(15)).toBe('speed / outing:energy');
    expect(at(16)).toBe('outing:energy / rest:energy');
    // 합숙 마지막 턴의 우정 훈련은 그대로 17%까지다
    expect(at(17, { turn: 64 })).toBe('speed / rest:energy');
    expect(at(18, { turn: 64 })).toBe('rest:energy / -');
  });
});

describe('레이스 적성 B 이상(B16)', () => {
  it('마장과 거리가 모두 B 이상이면 맞는 레이스다', () => {
    expect(RACE_APTITUDE).toBe(6);
    const goal = { text: null, status: 'short' as const, fansLeft: 100 };
    const at = (turf: number, mile: number) =>
      plan(input({ goal }, [], { aptitudes: { ...MILER, turf, mile } }));
    for (const [turf, mile] of [
      [6, 6],
      [6, 7],
      [7, 6],
    ] as const)
      expect(at(turf, mile)).toBe('race:goal / -');
    expect(at(6, 5)).toBe('- / -');
    expect(at(5, 6)).toBe('- / -');
  });
  it('더트의 낮은 팬 수 기준은 그대로 더트 A부터다', () => {
    const dirt = { ...MILE, terrain: 'dirt' } as Race;
    const milestone = (n: number) => {
      const { pick } = trainingAdvice(
        input({ turn: 45 }, [press('speed', 1)], {
          races: [dirt],
          aptitudes: { ...MILER, turf: 3, dirt: n },
        }),
      );
      return pick?.kind === 'race' && pick.why === 'fans' ? pick.milestone?.fans : null;
    };
    expect([6, 7].map(milestone)).toEqual([60_000, 40_000]);
  });
});

describe('약한 훈련 대신 레이스(B16)', () => {
  const lone = (x: Partial<TrainingMenuRead> & { bond?: number } = {}) => press('speed', 1, x);
  const at = (
    menus: TrainingMenuRead[],
    t: Partial<AdviceTurn> = {},
    x: Partial<AdviceInput> = {},
  ) => plan(input(t, menus, x));
  const LIGHT = 'race:light / speed';

  it('우정 훈련이 1명뿐이고 스킬 Pt가 30 미만이면 레이스가 추천, 그 훈련이 대안이다', () => {
    expect(at([lone({ skillPt: 29 })])).toBe(LIGHT);
    expect(at([lone({ skillPt: 30 })])).toBe('speed / -');
    expect(at([press('speed', 2)])).toBe('speed / -');
    // 팬 수 기준이 남았으면 그것이 이유다
    expect(at([lone()], { turn: 45 })).toBe('race:fans / speed');
    // 우정도 쌓기도 핵심 힌트도 없는 턴은 더 약하다
    expect(at([press('speed', 0), press('power', 0, { gains: [0, 0, 8, 0, 0] })])).toBe(LIGHT);
  });
  it('우정을 쌓는 훈련이 먼저인 턴이나, 우정이 없는데 쌓기를 못 읽은 턴은 훈련이 추천이다', () => {
    // 주니어 데뷔 뒤: 쌓기 2명 이상이 우정 1명보다 먼저다
    expect(at([lone(), press('power', 0, { bond: 2 })], { turn: 20 })).toMatch(/^power \//);
    expect(at([press('power', 0, { bond: 2 })])).toMatch(/^power \//);
    const veiled = press('speed', 0, { partners: undefined });
    expect(at([veiled, press('power', 0, { gains: [0, 0, 8, 0, 0] })])).toMatch(/^speed \//);
  });
  it('우정 1명인 훈련에 쌓을 서포트 2명이 함께 있으면 훈련이 추천이고 레이스는 대안이다', () => {
    // 주니어 18턴: 우정 1명 + 쌓기 2명, 스킬 Pt 5
    expect(at([lone({ bond: 2 })], { turn: 18 })).toBe('speed / race:light');
    expect(at([lone({ bond: 1 })], { turn: 18 })).toBe(LIGHT);
    // 쌓기는 다른 훈련에 있어도 같다. 쌓는 시기가 지났거나 그 훈련이 위험하면 그대로 레이스다
    const build = (x: Partial<TrainingMenuRead> = {}) => press('power', 0, { bond: 2, ...x });
    expect(at([lone(), build()])).toBe('speed / race:light');
    expect(at([lone(), build({ failRate: 16 })])).toBe(LIGHT);
    expect(at([lone({ bond: 2 })], { turn: 45 })).toBe('race:fans / speed');
  });
  describe('핵심 힌트가 있어도 레이스가 추천이다(B16a)', () => {
    const deck = { supports: ['s', null, null, null, null, null] };
    const missing = { skillId: 'k', cards: [], training: true, event: false, gone: false };
    /** 덱에 핵심 힌트가 남았다 */
    const key = {
      state: replay([
        { kind: 'deck', key: 'd', seq: 1, at: 0, deck },
      ] as unknown as TrainingEntry[]),
      missing: [{ ...missing, planned: false, grade: 'core' as const }],
      skills: { byId: () => ({ id: 'k', name: '충동' }), match: () => null } as never,
      support: () => ({ type: 'speed', hintSkills: ['k'] }),
      gradeOf: () => 'core' as const,
    } as Partial<AdviceInput>;
    const marked = (...stats: StatName[]) => ({ hintButtons: STATS.map((s) => stats.includes(s)) });
    const given = (stat: StatName, friendship: boolean, bond = 0) => ({
      ...marked(stat),
      partners: [
        { ...face('speed', friendship), bond: 90, band: 'orange' as const, hint: true },
        ...Array.from({ length: bond }, () => face('guts', false)),
      ],
    });
    const hinted = (x: Partial<TrainingMenuRead> = {}) =>
      press('wit', 0, { ...given('wit', false), ...x });

    it('APK 487의 30·50·68턴: 우정 1명인 훈련과 `!`가 뜬 지능, 스킬 Pt는 모두 30 미만', () => {
      const guts = press('guts', 1, { skillPt: 20, ...marked('wit') });
      expect(at([guts, hinted({ skillPt: 25 })], {}, key)).toBe('race:light / guts');
      const speed = (...stats: StatName[]) => lone({ skillPt: 27, ...marked(...stats) });
      const wit = hinted({ skillPt: 17 });
      expect(at([speed('wit'), wit], { turn: 50 }, key)).toBe('race:fans / speed');
      // 68턴은 스피드에도 `!`가 떴다
      const both = lone({ ...given('speed', true), skillPt: 27, ...marked('speed', 'wit') });
      expect(at([both, { ...wit, ...marked('speed', 'wit') }], { turn: 68 }, key)).toBe(
        'race:fans / speed',
      );
      // 힌트가 있는 훈련이 30 이상이면 그대로 훈련이다
      expect(at([guts, hinted({ skillPt: 30 })], {}, key)).toBe('guts / wit');
    });
    it('우정 훈련이 없고 핵심 힌트만 있어도, 아직 안 눌러 본 힌트여도 같다', () => {
      expect(at([hinted()], {}, key)).toBe('race:light / wit');
      expect(at([lone(marked('power'))], {}, key)).toBe(LIGHT);
      const plain = press('speed', 0, { ...marked('power'), gains: [0, 0, 0, 0, 0] });
      expect(at([plain], {}, key)).toBe('race:light / press:power');
      // `!`를 못 읽은 것도 막지 않는다
      expect(at([press('speed', 0, { hintButtons: undefined })], {}, key)).toBe('race:light / -');
    });
    it('위험해서 권하지 않는 훈련의 우정은 레이스를 막지 않는다', () => {
      const risky = (x: Partial<TrainingMenuRead> & { bond?: number } = {}) =>
        press('guts', 1, { failRate: 16, ...marked('wit'), ...x });
      expect(at([risky(), hinted()], {}, key)).toBe('race:light / wit');
      // 핵심 힌트가 없어도, 위험한 훈련에 쌓을 서포트가 있어도 같다
      const plain = press('power', 0, { gains: [0, 0, 8, 0, 0] });
      expect(at([press('guts', 1, { failRate: 16 }), plain])).toMatch(/^race:light \//);
      expect(at([risky({ bond: 2 }), hinted()], {}, key)).toBe('race:light / wit');
      // 안전하면 쌓을 서포트가 먼저고, 위험해도 우정이 2명이거나 스킬 Pt가 30 이상이면 약한 턴이 아니다
      expect(at([risky({ bond: 2, failRate: 15 }), hinted()], {}, key)).not.toMatch(/^race/);
      expect(at([press('guts', 2, { failRate: 16 }), hinted()], {}, key)).not.toMatch(/^race/);
      expect(at([risky({ skillPt: 30 }), hinted()], {}, key)).not.toMatch(/^race/);
    });
    it('쌓을 서포트가 2명 이상이거나 안 눌러 본 우정 훈련이 있으면 그것이 먼저다', () => {
      expect(at([lone(given('speed', true, 2))], {}, key)).toBe('speed / race:light');
      expect(at([lone(marked('wit')), hinted(given('wit', false, 2))], {}, key)).toMatch(
        /^(speed|wit) \/ race:light$/,
      );
      // 레이스가 추천이 아니면 안 눌러 본 힌트는 전처럼 대안에 남는다
      expect(at([lone({ bond: 2, ...marked('power') })], {}, key)).toBe('speed / press:power');
      const lit = { friendshipButtons: [true, true, false, false, false] };
      expect(at([lone({ ...given('speed', true), ...lit })], {}, key)).toBe(
        'speed / press:stamina',
      );
      // 우정 훈련이 더 있는지 못 읽었으면 우정이 없다고 하지 않는다
      const unread = { friendshipButtons: undefined };
      expect(at([hinted(unread)], {}, key)).not.toMatch(/^race/);
    });
    it('우정 2명, 여름 합숙, 낮거나 모르는 체력, 두 번 이은 출전, 맞지 않는 적성, 인자작은 그대로다', () => {
      const menus = [lone(given('speed', true))];
      expect(at(menus, {}, key)).toBe(LIGHT);
      expect(at([press('speed', 2, marked('speed'))], {}, key)).not.toContain('race');
      for (const turn of [37, 40, 61, 64]) expect(at(menus, { turn }, key)).toBe('speed / -');
      expect(at(menus, { energy: 50 }, key)).not.toContain('race');
      expect(at(menus, { energy: null }, key)).toBe('speed / race:light');
      expect(at(menus, {}, { ...key, racesInRow: 2 })).toBe('speed / race:light');
      expect(at(menus, {}, { ...key, aptitudes: { ...MILER, mile: 5 } })).toBe('speed / -');
      expect(at(menus, {}, { ...key, factorRun: true })).not.toContain('race');
      expect(at(menus, {}, { ...key, scenarioId: 'ura' })).toBe('speed / -');
    });
  });
  it('레이스로 특훈권이 버려질 수 있으면 대안은 기다리는 외출이다. 목표의 팬 수가 이유여도 같다', () => {
    const island = { gain: 90, left: 0, goal: 'plan' as const, evalTurns: 11, done: false };
    const ready = { state: 'ready' as const, friends: 1, hint: false };
    const near = lone({ island, islandSpecial: ready } as Partial<TrainingMenuRead>);
    const goal = { text: null, status: 'short' as const, fansLeft: 100 };
    expect(at([near])).toBe('race:light / outing:save');
    expect(at([near], { turn: 45 })).toBe('race:fans / outing:save');
    expect(at([near], { goal })).toBe('race:goal / outing:save');
    // 훈련이 약하지 않아 훈련이 추천일 때와, 나갈 레이스가 이번뿐일 때는 그대로다
    expect(at([{ ...near, skillPt: 30 }], { goal })).toBe('speed / race:goal');
    const once = { ...MILE, schedule: [{ year: 2, month: 3, half: 2 }] } as Race;
    expect(at([near], { goal }, { races: [once] })).toBe('race:goal / speed');
    // 버려질 특훈권이 없으면 그 훈련이 대안이다
    expect(at([lone()], { goal })).toBe('race:goal / speed');
  });
  it('데뷔 전, 여름 합숙, 낮거나 모르는 체력, 인자작, 다른 시나리오에서는 그대로다', () => {
    expect(at([lone()], { turn: 10 })).not.toContain('race');
    for (const turn of [37, 40, 61, 64]) expect(at([lone()], { turn })).toBe('speed / -');
    expect(at([lone()], { energy: 50 })).not.toContain('race');
    expect(at([lone()], { energy: null })).toBe('speed / race:light');
    expect(at([lone()], {}, { factorRun: true })).not.toContain('race');
    expect(at([lone()], {}, { scenarioId: 'ura' })).toBe('speed / -');
    expect(at([lone()], {}, { aptitudes: { ...MILER, mile: 5 } })).toBe('speed / -');
  });
  it('두 번 이어 나갔으면 대안으로만 낸다', () => {
    expect(at([lone()], {}, { racesInRow: 1 })).toBe(LIGHT);
    expect(at([lone()], {}, { racesInRow: 2 })).toBe('speed / race:light');
  });
  it('안 눌러 본 우정 훈련이 있거나 의욕이 낮으면 그것이 먼저다', () => {
    const lit = lone({ friendshipButtons: [true, true, false, false, false] });
    expect(at([lit])).toBe('speed / press:stamina');
    expect(at([lone()], { mood: 'bad' })).toMatch(/^outing:low \//);
  });
  it('출주표, 건설 계획의 마지막 기회, 우정이 많은 섬 특훈이 먼저다', () => {
    const state = replay([
      { key: 'e', seq: 1, at: 1, kind: 'race-entries', entries: [{ turn: 30, raceId: '1' }] },
    ] as unknown as TrainingEntry[]);
    expect(at([lone()], {}, { state })).toBe('race:entry / speed');
    const fills = { gain: 10, left: 0, goal: 'plan' as const, evalTurns: 1, done: false };
    expect(at([lone({ island: fills })])).toMatch(/^speed \//);
    const ready = { state: 'ready' as const, friends: 3, hint: false };
    const island = { gain: 10, left: 60, goal: 'plan' as const, evalTurns: 6, done: false };
    expect(at([lone({ island, islandSpecial: ready } as Partial<TrainingMenuRead>)])).toMatch(
      /^special:/,
    );
  });
});

describe('배운 스킬은 살 수 있는 스킬이 아니다(D499)', () => {
  const dict = buildSkillDictionary([
    { id: '203322', name: '달려 내려가기', cost: 120 },
    { id: '203321', name: '윗단계', cost: 120 },
    { id: '2', name: '충동', cost: 100 },
  ]);
  const tiers = {
    byId: dict.byId,
    lower: (id: string) => (id === '203321' ? ['203322'] : []),
    family: (id: string) => (id.startsWith('20332') ? ['203321', '203322'] : [id]),
  } as unknown as BudgetSkills;
  const E = (seq: number, body: object) =>
    ({ key: `k${seq}`, seq, at: seq * 60_000, ...body }) as TrainingEntry;
  const seen = (seq: number, name: string, x: object) =>
    E(seq, { kind: 'skill-seen', name, hintLv: null, cost: null, ...x });
  const listed = [
    seen(1, '달려 내려가기', { hintLv: 1, cost: 108 }),
    seen(2, '충동', { hintLv: 1, cost: 90 }),
  ];
  const names = (log: TrainingEntry[]) => {
    const state = replay(log, { skills: dict, tiers });
    const t = { turn: 74, turnsLeft: 1, skillPt: 1000 };
    const { first } = trainingAdvice(
      input(t, [], { state, skills: dict, tiers, gradeOf: () => 'core' }),
    );
    return first?.kind === 'buy-skills' ? first.names : [];
  };
  it("69턴의 '스킬 획득 완료'가 기록에 있으면 파이널즈의 목록에서 빠진다", () => {
    expect([...names([...listed, seen(3, '달려 내려가기', { acquired: true })])]).toEqual(['충동']);
    // 한 글자 틀리게 읽혀도, 윗단계를 배워도 같다
    expect(names([...listed, seen(3, '달려 내려기기', { acquired: true })])).toEqual(['충동']);
    const up = names([
      ...listed,
      E(3, { kind: 'set-acquired', skillId: '203321', acquired: true }),
    ]);
    expect(up).toEqual(['충동']);
  });
  it('완료 창을 못 읽어 기록이 없으면 남는다: 배운 것을 짐작하지 않는다', () => {
    expect(names(listed)).toEqual(['충동', '달려 내려가기']);
  });
});
