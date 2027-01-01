/** 시나리오별 규칙(TRN-13 4단계): 같은 상황에서 시나리오마다 추천과 대안이 어떻게 달라지는지 */
import { describe, expect, it } from 'vitest';
import type { TrainingIsland } from '@uma/schema/capture';
import type { Race } from '@uma/schema/data';
import { replay, type StatName } from '../training/index.ts';
import {
  STYLED_SCENARIOS,
  outingChoice,
  trainingAdvice,
  type AdviceGroup,
  type AdviceInput,
  type AdviceTurn,
  type TrainingMenuRead,
  type TurnChoice,
} from './index.ts';

/** 턴마다 열리는 잔디 마일 레이스 */
const every = (id: string, grade: Race['grade']): Race =>
  ({
    id,
    nameKo: grade,
    grade,
    terrain: 'turf',
    distance: 1600,
    schedule: Array.from({ length: 72 }, (_, k) => ({
      year: Math.floor(k / 24) + 1,
      month: Math.floor((k % 24) / 2) + 1,
      half: (k % 2) + 1,
    })),
  }) as unknown as Race;
const G1 = every('1', 'G1');
const G3 = every('2', 'G3');
const MILER = { turf: 7, dirt: 1, short: 5, mile: 7, middle: 6, long: 1 };
const DIRT = { ...MILER, turf: 3, dirt: 7 };

const STATS: StatName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];
const press = (
  selected: StatName,
  friends: number,
  x: Partial<TrainingMenuRead> = {},
): TrainingMenuRead => ({
  selected,
  gains: STATS.map((s) => (s === selected ? 10 : 0)),
  skillPt: 5,
  failRate: 0,
  partners: Array.from({ length: friends }, () => ({
    type: selected,
    bond: 90,
    band: 'orange' as const,
    hint: false,
    friendship: true,
  })),
  friendshipButtons: STATS.map((s) => s === selected && friends > 0),
  hintButtons: STATS.map(() => false),
  ...x,
});
const input = (
  scenarioId: string | null,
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
  scenarioId,
  trainee: 't',
  runnerCardId: 't',
  targetStats: { speed: 1200, stamina: 1200, power: 1200, guts: null, wit: null },
  gradeOf: () => null,
  skills: null,
  tiers: null,
  events: null,
  menus,
  races: [G3, G1],
  aptitudes: MILER,
  ...x,
});
const short = (c: TurnChoice | null) => {
  switch (c?.kind) {
    case undefined:
      return '-';
    case 'training':
      return c.facts.stat;
    case 'press':
      return `press:${c.stats.join(',')}`;
    case 'race':
      if (c.why === 'entry') return 'race:entry';
      return `race:${c.milestone ? `${c.milestone.turn}/${c.milestone.fans}` : c.why}`;
    default:
      return `${c!.kind}:${(c as { why: string }).why}`;
  }
};
const plan = (i: AdviceInput, ...off: AdviceGroup[]) => {
  const { pick, alt } = trainingAdvice(i, new Set(off));
  return `${short(pick)} / ${short(alt)}`;
};

type PARTNERS = NonNullable<TrainingMenuRead['partners']>;
const NOTHING = [press('speed', 0), press('power', 0, { gains: [0, 0, 8, 0, 0] })];
const RISKY = [press('speed', 1, { failRate: 16 })];
/** 평가회까지 2턴, 이번에 채우지 못함 */
const LATE: TrainingIsland = { gain: 10, left: 30, goal: 'plan', evalTurns: 2, done: false };
const SITUATIONS: [string, Partial<AdviceTurn>, TrainingMenuRead[]][] = [
  ['우정 1명', {}, [press('speed', 1)]],
  ['우정 2명', {}, [press('speed', 2)]],
  ['좋은 훈련 없음', {}, NOTHING],
  ['없음, 클래식 11월', { turn: 45 }, NOTHING],
  ['체력 40', { energy: 40 }, RISKY],
  [
    '체력 40, 지능 0%',
    { energy: 40 },
    [press('speed', 0, { failRate: 16 }), press('wit', 0, { gains: [0, 0, 0, 0, 9] })],
  ],
  ['클래식 6월', { turn: 36, energy: 60 }, [press('speed', 1)]],
  ['시니어 5월 후반', { turn: 58, energy: 60 }, [press('speed', 1)]],
  ['평가회 직전', {}, [press('speed', 1, { island: LATE })]],
];

describe('시나리오마다의 추천 / 대안', () => {
  it('상황마다의 표', () => {
    const table = SITUATIONS.map(([name, t, menus]) => {
      const by = new Map<string, string[]>();
      for (const id of [...STYLED_SCENARIOS, 'onsen', null]) {
        const text = plan(input(id, t, menus));
        by.set(text, [...(by.get(text) ?? []), id ?? '모름']);
      }
      return [name, ...[...by].map(([text, ids]) => `${text}  ← ${ids.join(' ')}`)].join('\n    ');
    });
    expect(`\n${table.join('\n')}\n`).toMatchInlineSnapshot(`
      "
      우정 1명
          speed / -  ← ura aoharu grand-live grand-masters larc uaf daihoshoku mecha legends onsen 모름
          race:first / speed  ← climax
          race:light / speed  ← mujinto
      우정 2명
          speed / -  ← ura aoharu climax grand-live grand-masters larc uaf daihoshoku mecha legends mujinto onsen 모름
      좋은 훈련 없음
          speed / race:weak  ← ura
          speed / -  ← aoharu grand-live grand-masters larc uaf daihoshoku mecha legends onsen 모름
          race:first / speed  ← climax
          race:light / speed  ← mujinto
      없음, 클래식 11월
          speed / race:51/60000  ← ura aoharu grand-live grand-masters uaf daihoshoku mecha
          race:first / speed  ← climax
          speed / -  ← larc legends onsen 모름
          race:51/60000 / speed  ← mujinto
      체력 40
          rest:energy / -  ← ura aoharu climax grand-live grand-masters uaf daihoshoku mecha legends onsen 모름
          - / -  ← larc
          outing:energy / rest:energy  ← mujinto
      체력 40, 지능 0%
          rest:energy / -  ← ura aoharu climax grand-live grand-masters uaf daihoshoku mecha legends onsen 모름
          - / -  ← larc
          outing:energy / rest:energy  ← mujinto
      클래식 6월
          rest:camp / speed  ← ura aoharu grand-live grand-masters
          rest:camp / race:first  ← climax
          outing:refill / speed  ← larc
          speed / -  ← uaf daihoshoku mecha legends onsen 모름
          race:light / speed  ← mujinto
      시니어 5월 후반
          speed / -  ← ura aoharu grand-live grand-masters uaf daihoshoku mecha legends onsen 모름
          race:first / speed  ← climax
          outing:refill / speed  ← larc
          race:72/120000 / speed  ← mujinto
      평가회 직전
          speed / -  ← ura aoharu grand-live grand-masters larc uaf daihoshoku mecha legends onsen 모름
          race:first / speed  ← climax
          race:light / speed  ← mujinto
      "
    `);
  });
});

describe('레이스', () => {
  it('클라이맥스: 우정 훈련이 2명 이상이거나 수를 못 읽었으면 훈련이 먼저다. 안 눌러 봤어도 레이스를 말한다', () => {
    const at = (menus: TrainingMenuRead[], t: Partial<AdviceTurn> = {}, ...off: AdviceGroup[]) =>
      plan(input('climax', t, menus), ...off);
    expect(at([])).toBe('race:first / -');
    expect(at([press('speed', 3)])).toBe('speed / -');
    expect(at([press('speed', 1, { partners: undefined })])).toBe('speed / -');
    // 안 눌러 본 우정 훈련은 대안에 꼭 들어간다
    const lit = { friendshipButtons: [false, true, false, false, false] };
    expect(at([press('speed', 0, lit)])).toBe('race:first / press:stamina');
    // 체력이 낮거나 껐으면 앞에 두지 않는다
    expect(at([press('speed', 1)], { energy: 50 })).toBe('speed / rest:energy');
    expect(at([press('speed', 1)], { energy: null })).toBe('speed / -');
    expect(at([press('speed', 1)], {}, 'race')).toBe('speed / -');
    expect(at([press('speed', 1)], {}, 'bond')).toBe('- / -');
    // 합숙 기간은 훈련이 먼저다
    expect(at([press('speed', 1)], { turn: 38 })).toBe('speed / -');
    // 실패율 때문에 뒤로 간 우정 3명이나, 우정인지 못 읽은 훈련이 있어도 훈련이 먼저다
    const risky = press('speed', 3, { failRate: 16 });
    expect(at([risky, press('power', 0)])).toBe('power / -');
    const unread = press('stamina', 0, { partners: undefined, friendshipButtons: undefined });
    expect(at([press('speed', 1, { friendshipButtons: undefined }), unread])).toBe('speed / -');
    expect(at([press('speed', 1)], {}, 'scenario')).toBe('speed / -');
  });
  it('클라이맥스: 훈련보다 먼저 두는 것은 G3부터다', () => {
    const at = (grade: Race['grade']) =>
      plan(input('climax', {}, [press('speed', 1)], { races: [every('9', grade)] }));
    expect((['G1', 'G2', 'G3', 'OP', 'Pre-OP'] as const).map(at)).toEqual([
      'race:first / speed',
      'race:first / speed',
      'race:first / speed',
      'speed / -',
      'speed / -',
    ]);
  });
  it('개선문: 원정과 시니어 10월부터는 목표의 팬 수가 모자라도 레이스가 없다', () => {
    const goal = { text: null, status: 'short' as const, fansLeft: 100 };
    const races = [36, 37, 40, 41, 61, 64, 65, 66, 67, 72].filter(
      (turn) => plan(input('larc', { turn, goal, energy: 100 }, []), 'scenario') !== '- / -',
    );
    expect(races).toEqual([36, 41, 65, 66]);
  });
  it('URA의 약한 턴에는 G1만. 이기면 쓰는 체력은 확인한 시나리오만 안다', () => {
    expect(plan(input('ura', {}, NOTHING, { races: [G3] }))).toBe('speed / -');
    const cost = (id: string) => {
      const goal = { text: null, status: 'short' as const, fansLeft: 100 };
      const { pick } = trainingAdvice(input(id, { goal }, []));
      return pick?.kind === 'race' ? pick.cost : undefined;
    };
    expect(['ura', 'aoharu', 'climax', 'mecha', 'onsen'].map(cost)).toEqual([
      15,
      15,
      20,
      null,
      null,
    ]);
  });
  it('해마다 12월 후반에는 이어 나가도 불이익이 없다', () => {
    const goal = { text: null, status: 'short' as const, fansLeft: 100 };
    const risky = (turn: number) => {
      const { pick } = trainingAdvice(input('climax', { turn, goal }, []));
      return pick?.kind === 'race' && pick.why !== 'entry' ? pick.streakRisk : undefined;
    };
    expect([23, 24, 47, 48, 71, 72].map(risky)).toEqual([true, false, true, false, true, false]);
  });
  it('팬 수 기준: 클래식 7월부터 다음 기준을 말하고, 더트 특화는 낮다. 합숙 기간에는 말하지 않는다', () => {
    const at = (turn: number, x: Partial<AdviceInput> = {}) =>
      plan(input('aoharu', { turn }, NOTHING, x));
    expect([36, 40, 41, 50, 51, 55, 64, 71, 72].map((t) => at(t))).toEqual([
      'speed / -',
      'speed / -',
      'speed / race:51/60000',
      'speed / race:51/60000',
      'speed / race:55/70000',
      'speed / race:72/120000',
      'speed / -',
      'speed / race:72/120000',
      'speed / -',
    ]);
    const dirt = { ...G1, terrain: 'dirt' } as Race;
    expect(at(41, { aptitudes: DIRT, races: [dirt] })).toBe('speed / race:51/40000');
    // 잔디도 달릴 수 있으면 잔디의 기준이다
    const both = { ...DIRT, turf: 6 };
    expect(at(41, { aptitudes: both, races: [dirt] })).toBe('speed / race:51/60000');
  });
});

describe('약한 턴', () => {
  it('무인도: 눌러 본 훈련이 약하고 스킬 Pt도 적으면 맞는 레이스가 추천이다(B16). 등급은 가리지 않는다', () => {
    const at = (menus: TrainingMenuRead[], t: Partial<AdviceTurn> = {}) =>
      plan(input('mujinto', t, menus, { races: [every('9', 'OP')] }));
    expect(at(NOTHING)).toBe('race:light / speed');
    expect(at(NOTHING, { turn: 45 })).toBe('race:51/60000 / speed');
    // 스킬 Pt가 많으면 전처럼 대안이다
    expect(at(NOTHING.map((r) => ({ ...r, skillPt: 30 })))).toBe('speed / race:weak');
    expect(at([press('speed', 2)])).toBe('speed / -');
    expect(at(NOTHING, { energy: 50 })).toBe('speed / outing:energy');
  });
  it('무인도: 우정이 1명이고 스킬 Pt도 적으면 레이스가 추천이다(B16)', () => {
    const at = (
      menus: TrainingMenuRead[],
      t: Partial<AdviceTurn> = {},
      x: Partial<AdviceInput> = {},
      ...off: AdviceGroup[]
    ) => plan(input('mujinto', t, menus, x), ...off);
    const lone = (skillPt: number | null) => [press('speed', 1, { skillPt })];
    expect(at(lone(29))).toBe('race:light / speed');
    // Pt가 많거나 못 읽었거나, 하나라도 많거나, 우정이 2명
    for (const menus of [lone(30), lone(null), [...lone(5), press('wit', 0, { skillPt: 30 })]])
      expect(at(menus)).not.toContain('race');
    expect(at([press('speed', 2)])).toBe('speed / -');
    // 합숙, 낮은 체력, 인자작, 레이스나 우정을 끔
    expect(at(lone(5), { turn: 38 })).toBe('speed / -');
    expect(at(lone(5), { energy: 50 })).not.toContain('race');
    // 체력을 모르면 대안까지만
    expect(at(lone(5), { energy: null })).toBe('speed / race:light');
    expect(at([press('speed', 0)], { energy: null }, { targetStats: null })).toBe('- / -');
    expect(at(lone(5), {}, { factorRun: true })).not.toContain('race:light');
    for (const off of ['race', 'bond'] as const)
      expect(at(lone(5), {}, {}, off)).not.toContain('race');
    // 채울 스탯을 모르고 우정도 쌓을 서포트도 없음. 하나라도 덜 읽었으면 약하다고 하지 않는다
    const empty = [press('speed', 0)];
    expect(at(empty, { turn: 45 }, { targetStats: null })).toBe('race:51/60000 / -');
    expect(at(empty, {}, { targetStats: null })).toBe('race:light / -');
    const veiled = [press('speed', 0, { partners: undefined })];
    expect(at(veiled, {}, { targetStats: null })).toBe('- / -');
  });
  it('무인도: 평가회가 체력을 채워 주는 턴에는 쉬기보다 레이스가 먼저다', () => {
    const risky = [press('speed', 1, { failRate: 38 })];
    const at = (turn: number, x: Partial<AdviceInput> = {}, t: Partial<AdviceTurn> = {}) =>
      plan(input('mujinto', { turn, energy: 40, ...t }, risky, x));
    expect(at(24)).toBe('race:recover / rest:energy');
    expect(at(48)).toBe('race:recover / outing:energy');
    expect(at(60)).toBe('race:recover / outing:energy');
    // 앞뒤 턴, 클래식 합숙 직전, 맞는 레이스가 없거나 의욕이 낮거나 체력을 모름
    for (const turn of [23, 25, 47, 49]) expect(at(turn)).not.toContain('recover');
    expect(at(36)).toBe('outing:energy / rest:energy');
    expect(at(24, { races: [] })).toBe('rest:energy / -');
    expect(at(24, {}, { mood: 'bad' })).not.toContain('recover');
    expect(at(24, {}, { energy: null })).not.toContain('recover');
    expect(plan(input('mujinto', { turn: 24, energy: 40 }, risky), 'scenario')).toBe(
      'rest:energy / -',
    );
    // 목표의 팬 수가 모자라면 그것을 말한다
    const goal = { text: null, status: 'short' as const, fansLeft: 5000 };
    expect(at(48, {}, { goal })).toBe('race:goal / outing:energy');
    // 실패율이 0%인 훈련이 있으면 그것이 먼저다
    const safe = [press('wit', 1)];
    const { pick, alt } = trainingAdvice(input('mujinto', { turn: 24, energy: 40 }, safe));
    expect([pick?.kind, alt]).toMatchObject(['training', { why: 'recover', recover: 20 }]);
    expect(plan(input('ura', { turn: 24, energy: 40 }, risky))).toBe('rest:energy / -');
  });
  it('무인도: 클래식부터 체력이 낮으면 외출이 휴식보다 먼저다. 합숙과 인자작은 아니다', () => {
    const risky = [press('speed', 1, { failRate: 16 })];
    const at = (turn: number, x: Partial<AdviceInput> = {}) =>
      plan(input('mujinto', { turn, energy: 40 }, risky, { races: [], ...x }));
    expect(at(24)).toBe('rest:energy / -');
    for (const turn of [25, 45, 70]) expect(at(turn)).toBe('outing:energy / rest:energy');
    expect(at(38)).toBe('rest:energy / -');
    expect(at(45, { factorRun: true })).not.toContain('outing');
    expect(plan(input('ura', { turn: 45, energy: 40 }, risky))).not.toContain('outing');
  });
  it('팬 수 기준만 확인한 시나리오는 모두 같은 때에만 레이스를 대안으로 낸다', () => {
    const same = ['aoharu', 'grand-live', 'grand-masters', 'uaf', 'daihoshoku', 'mecha'];
    const cases: [Partial<AdviceTurn>, TrainingMenuRead[], string][] = [
      [{ turn: 45 }, NOTHING, 'speed / race:51/60000'],
      [{ turn: 45 }, [press('speed', 1)], 'speed / -'], // 우정 훈련이 있음
      [{ turn: 45 }, [], '- / -'], // 안 눌러 봄
      [{ turn: 45, energy: 50 }, NOTHING, 'speed / rest:energy'],
      [{ turn: 38 }, NOTHING, 'speed / -'], // 합숙 기간
      [{ turn: 30 }, NOTHING, 'speed / -'], // 클래식 7월 전
    ];
    for (const [t, menus, want] of cases)
      for (const id of same) expect([id, plan(input(id, t, menus))]).toEqual([id, want]);
    // Legends는 팬 수로 오르지 않는다
    expect(plan(input('legends', { turn: 45 }, NOTHING))).toBe('speed / -');
  });
  it('근거를 뺀 규칙은 말하지 않는다: 무인도의 외출, 메카의 레이스 우선, Legends의 휴식 대신 지능', () => {
    const lone = [press('speed', 1, { skillPt: 40 })];
    expect(plan(input('mujinto', {}, lone))).toBe('speed / -');
    expect(plan(input('mecha', { mood: 'bad' }, [press('speed', 0)]))).toBe('outing:low / -');
    const wit = [press('speed', 0, { failRate: 16 }), press('wit', 0, { gains: [0, 0, 0, 0, 9] })];
    expect(plan(input('legends', { energy: 40 }, wit))).toBe('rest:energy / -');
  });
  it('못 읽은 것이 있으면 없다고 하지 않는다', () => {
    const at = (id: string, x: Partial<TrainingMenuRead>) =>
      plan(input(id, {}, [press('speed', 1, { skillPt: 40, ...x })]));
    expect(at('mujinto', { friendshipButtons: [true, null, false, false, false] })).toBe(
      'speed / -',
    );
    expect(at('mujinto', { partners: undefined })).toBe('speed / -');
    // 한 명은 확실하고 한 명은 모름: 2명일 수 있다
    const sure = press('speed', 1).partners![0]!;
    const partners = [sure, { ...sure, friendship: null }] as PARTNERS;
    for (const id of ['mujinto', 'climax']) expect(at(id, { partners })).toBe('speed / -');
    // 핵심 힌트가 남았는데 안 눌러 본 훈련의 `!`가 가려짐
    const hints: Partial<AdviceInput> = {
      state: {
        ...replay([]),
        deck: { ...replay([]).deck, supports: ['c', null, null, null, null, null] },
      },
      support: () => ({ type: 'wit', hintSkills: ['h'] }),
      missing: [{ skillId: 'h', training: true } as never],
      gradeOf: () => 'core',
      skills: { byId: () => ({ id: 'h', name: '충동' }) } as never,
    };
    const covered = (hint: boolean | null) =>
      NOTHING.map((r) => ({ ...r, hintButtons: [false, false, false, hint, false] }));
    expect(plan(input('ura', {}, covered(null), hints))).toBe('speed / -');
    expect(plan(input('ura', {}, covered(false), hints))).toBe('speed / race:weak');
    const veiled = NOTHING.map((r) => ({ ...r, partners: undefined }));
    expect(plan(input('ura', {}, veiled))).toBe('speed / -');
    // 끈 종류도 없다고 하지 않는다
    for (const off of ['bond', 'hints'] as const)
      expect(plan(input('ura', {}, NOTHING), off)).toBe('speed / -');
  });
});

it('평가회가 빠듯하면 건설 Pt가 없는 휴식을 대안으로 내지 않는다. 체력이 낮으면 쉬는 것이 추천이다', () => {
  const tight = [press('speed', 1, { island: LATE, failRate: 2 })];
  expect(plan(input('mujinto', { energy: 40 }, tight))).toBe('speed / -');
  expect(plan(input('ura', { energy: 40 }, tight))).toBe('speed / rest:energy');
  const menus = [press('speed', 1, { island: LATE, failRate: 16 })];
  const t = { energy: 40, mood: 'bad' } as const;
  expect(plan(input('mujinto', t, menus))).toBe('outing:energy / rest:energy');
});

it('어느 시나리오의 규칙으로 골랐는지 알린다', () => {
  const of = (id: string | null, ...off: AdviceGroup[]) =>
    trainingAdvice(input(id, {}, []), new Set(off)).scenario;
  expect([of('ura'), of('onsen'), of(null), of('ura', 'scenario')]).toEqual([
    'ura',
    null,
    null,
    undefined,
  ]);
});

describe('무인도의 섬 특훈', () => {
  type Read = Partial<TrainingMenuRead>;
  type Special = NonNullable<TrainingMenuRead['islandSpecial']>;
  const isle = (x: Partial<TrainingIsland> = {}, special: Partial<Special> = {}): Read => ({
    island: { gain: 90, left: 400, goal: 'ticket', evalTurns: 11, done: false, ...x },
    islandSpecial: { state: 'ready', friends: 3, hint: false, ...special },
  });
  const DONE = { left: null, goal: null, done: true };
  const at = (read: Read, friends = 1, t: Partial<AdviceTurn> = {}, ...off: AdviceGroup[]) =>
    plan(input('mujinto', t, [press('speed', friends, read)], { races: [] }), ...off);

  it('우정 훈련이 3명 이상이면 맨 앞이다. 다른 훈련의 우정이 더 많으면 아껴도 된다고 알린다', () => {
    expect(at(isle())).toBe('special:friendship / speed');
    expect(at(isle({}, { friends: 2 }))).toBe('speed / -');
    expect(at(isle(), 3)).toBe('special:friendship / speed');
    expect(at(isle(), 4)).toBe('speed / special:spare');
    const lit = { ...isle(), friendshipButtons: [true, false, false, false, true] };
    expect(at(lit, 4)).toBe('speed / press:wit');
    expect(at(lit, 3)).toBe('special:friendship / press:wit');
  });
  it('다음 특훈권이 곧 나오면 데뷔 전에는 먼저 쓰고, 그 뒤에는 우정 수를 함께 본다', () => {
    const near = { left: 90 };
    const by = (turn: number) =>
      [0, 1, 2, 3, null].map((friends) => at(isle(near, { friends }), 1, { turn }));
    const [first, alt] = ['special:expiring / speed', 'speed / special:expiring'];
    expect(by(11)).toEqual([first, first, first, first, first]);
    expect(by(20)).toEqual(['speed / -', alt, first, first, alt]);
    for (const turn of [30, 45, 60])
      expect(by(turn)).toEqual(['speed / -', 'speed / -', alt, first, alt]);
    // 안 눌러 본 우정 훈련이 우정이 모자란 섬 특훈보다 먼저다
    const lit = {
      ...isle(near, { friends: 2 }),
      friendshipButtons: [true, false, false, false, true],
    };
    expect(at(lit)).toBe('speed / press:wit');
    // 추천할 다른 것이 없으면 한 명이 모자라도 추천이다
    const alone = (turn: number, friends: number) =>
      plan(
        input('mujinto', { turn }, [press('speed', 0, isle(near, { friends }))], {
          races: [],
        }),
      );
    expect([alone(30, 2), alone(20, 1)]).toEqual(Array(2).fill('special:expiring / -'));
    expect([alone(30, 1), alone(20, 0)]).toEqual(Array(2).fill('- / -'));
    expect(at(isle(near), 4)).toBe('special:expiring / speed');
    expect(at(isle({ ...near, goal: 'plan' }, { friends: 2 }))).toBe(alt);
    // 우정을 끄면 우정 수로 뒤에 두지 않는다. 인자작은 자료가 없어 그대로다
    expect(at(isle(near, { friends: 0 }), 1, {}, 'bond')).toContain('special:expiring');
    const factor = input('mujinto', {}, [press('speed', 1, isle(near, { friends: 0 }))], {
      races: [],
      factorRun: true,
    });
    expect(plan(factor)).toContain('special:expiring / ');
    // 멀거나, 평가회가 먼저 오거나, 얼마나 남았는지 모르거나, 이미 채웠으면 말하지 않는다
    for (const x of [
      { left: 91 },
      { ...near, evalTurns: 1 },
      { left: null },
      { ...near, goal: null },
      DONE,
    ])
      expect(at(isle(x, { friends: 1 }))).toBe('speed / -');
  });
  it('클래식 합숙이 시작되기 전 마지막 턴에는 남기지 않는다. 우정이 적으면 시니어 합숙 전에는 남긴다', () => {
    const one = isle(DONE, { friends: 0 });
    expect(at(one, 1, { turn: 36 })).toBe('special:camp / speed');
    expect(at(one, 1, { turn: 35 })).toBe('speed / -');
    expect(at(one, 1, { turn: 35, turnsLeft: 1 })).toBe('special:camp / speed');
    expect(at(one, 1, { turn: 60 })).toBe('speed / -');
    expect(at(isle({}, { friends: 2 }), 1, { turn: 60 })).toBe('speed / -');
    expect(at(isle(), 1, { turn: 60 })).toBe('special:friendship / speed');
  });
  it('마지막 평가회 뒤에는 건설이 없어 서두르지 않는다', () => {
    expect(at(isle({ left: 0 }, { friends: 2 }), 1, { turn: 60 })).toContain('special:expiring');
    expect(at(isle({ left: 0 }, { friends: 1 }), 1, { turn: 65 })).not.toContain('special');
    expect(at(isle(), 1, { turn: 65 })).toContain('special:friendship');
  });
  it('계획을 채웠어도 우정이 3명 이상이면 쓰고, 적으면 다음 계획에 남긴다', () => {
    for (const [turn, evalTurns] of [
      [18, 6],
      [23, 1],
      [41, 7],
      [47, 1],
      [65, 0],
    ] as const) {
      const done = (friends: number) => at(isle({ ...DONE, evalTurns }, { friends }), 1, { turn });
      expect([turn, done(3)]).toEqual([turn, 'special:friendship / speed']);
      // 새 계획이 없는 시니어 합숙 뒤에는 남은 것을 쓸 자리로 알린다(T28 G5)
      const left = turn >= 65 ? 'special:leftover' : '-';
      expect([turn, done(2)]).toEqual([turn, `speed / ${left}`]);
    }
    expect(at(isle(DONE), 1, { turn: 36 })).toBe('special:camp / speed');
  });
  it('이번 훈련으로 특훈권이 버려지는데 우정이 적으면, 외출로 기다리는 것을 대안으로 낸다', () => {
    const near = (x: Partial<TrainingIsland> = {}, friends: number | null = 1) =>
      isle({ left: 0, goal: 'plan', ...x }, { friends });
    const save = 'speed / outing:save';
    expect(at(near())).toBe(save);
    const lit = { ...near(), friendshipButtons: [true, false, false, false, true] };
    expect(at(lit)).toBe('speed / press:wit');
    expect(at({ ...near(), failRate: 16 }, 1, { energy: 40 })).toBe('outing:energy / rest:energy');
    // 2명이면 섬 특훈이 대안이고, 다른 할 것이 없어 추천이면 기다리기가 대안이다
    expect(at(near({}, 2))).toBe('speed / special:expiring');
    const alone = [press('speed', 0, near({}, 2))];
    expect(plan(input('mujinto', {}, alone, { races: [] }))).toBe('special:expiring / outing:save');
    // 우정이 충분하거나 모르거나, 훈련해도 버려지지 않거나, 계획까지 얼마인지 모르거나, 평가회까지 남은 턴을 모를 때
    for (const read of [
      near({}, 3),
      near({}, null),
      near({ left: 90 }),
      near({ goal: 'ticket' }),
      near({ evalTurns: null }),
    ])
      expect(at(read)).not.toContain('save');
    // 버려진다는 사실은 남는다(D370)
    expect(at(near({ evalTurns: 1 }))).toBe('speed / special:expiring');
    // 바다의 집을 짓기 전, 다음 턴이 레이스 날, 휴식·외출이나 우정을 끔
    expect(at(near(), 1, { turn: 24 })).not.toContain('save');
    expect(at(near(), 1, { turn: 25 })).toBe(save);
    expect(at(near(), 1, { turnsLeft: 1 })).not.toContain('save');
    for (const off of ['condition', 'bond'] as const)
      expect(at(near(), 1, {}, off)).not.toContain('save');
    // 건설 Pt를 아끼는 외출이면 늘 사진집이다
    const { alt } = trainingAdvice(
      // 레이스도 건설 Pt를 올려 특훈권이 버려질 수 있다
      input('mujinto', {}, [press('speed', 1, near())]),
    );
    expect(alt).toMatchObject({ why: 'save', tucker: 'photo' });
  });
  it('외출에는 터커 외출에서 고를 것을 함께 알린다', () => {
    const tucker = (read: Read, t: Partial<AdviceTurn> = {}, ...off: AdviceGroup[]) =>
      trainingAdvice(
        input('mujinto', { mood: 'bad', ...t }, [press('speed', 1, read)], { races: [] }),
        new Set(off),
      ).pick;
    const NONE = { state: 'none' as const };
    expect(tucker(isle({}, NONE))).toMatchObject({ kind: 'outing', tucker: 'book' });
    expect(tucker(isle())).toMatchObject({ tucker: 'book' });
    expect(tucker(isle({ gain: 50, left: 30 }))).toMatchObject({ tucker: 'photo' });
    expect(tucker(isle({ gain: 51, left: 30 }))).toMatchObject({ tucker: 'book' });
    expect(tucker(isle({ gain: 80, left: 0 }))).toMatchObject({ tucker: 'photo' });
    // 계획을 채우는 것이 특훈권보다 먼저이고, 클래식 합숙이 시작되면 특훈권은 어차피 사라진다
    const last = isle({ gain: 50, left: 30, goal: 'plan', evalTurns: 1 });
    expect(tucker(last)).toMatchObject({ tucker: 'book' });
    // 책으로도 계획을 못 채우면 특훈권을 지킨다
    const far = { gain: 50, left: 30, evalTurns: 1 };
    expect(tucker(isle(far), { turn: 47 })).toMatchObject({ tucker: 'photo' });
    expect(tucker(isle({ gain: 50, left: 30 }), { turn: 36 })).toMatchObject({ tucker: 'book' });
    // 선까지 얼마인지 모르거나, 채웠거나, 단추를 모르거나, 건설이 끝났거나, 시나리오를 껐으면 말하지 않는다
    for (const c of [
      tucker(isle({ gain: 90, left: 0 })),
      tucker(isle({ goal: 'plan' })),
      tucker(isle({ gain: 70, left: 0, goal: 'plan', evalTurns: null })),
      tucker(isle(DONE, NONE)),
      tucker({ ...isle(), islandSpecial: undefined }),
      tucker(isle({}, NONE), { turn: 66 }),
      tucker(isle({}, NONE), {}, 'scenario'),
    ]) {
      expect(c).toMatchObject({ kind: 'outing' });
      expect(c).not.toHaveProperty('tucker');
    }
  });
  it('이벤트에서 쓸 답은 추천이 말하는 것과 같고, 외출을 권하지 않은 턴에도 있다', () => {
    const NONE = { state: 'none' as const };
    const answer = (read: Read, t: Partial<AdviceTurn> = {}, ...groups: AdviceGroup[]) => {
      const i = input('mujinto', t, [press('speed', 1, read)]);
      const off = new Set(groups);
      return outingChoice(i, off, trainingAdvice(i, off));
    };
    const good = isle({}, NONE);
    expect(trainingAdvice(input('mujinto', {}, [press('speed', 1, good)])).pick?.kind).not.toBe(
      'outing',
    );
    expect(answer(good)).toBe('book');
    expect(answer(isle({ gain: 50, left: 30 }))).toBe('photo');
    // 특훈권을 지키려고 기다리는 외출은 규칙이 말하지 않아도 사진집이다
    expect(answer(isle({ left: 0, goal: 'plan' }, { friends: 1 }))).toBe('photo');
    expect(answer(isle(DONE, NONE))).toBeNull();
    expect(answer(good, {}, 'scenario')).toBeNull();
  });
  it('평가회 전에 계획을 채울 마지막 기회인 훈련은 섬 특훈보다 먼저다', () => {
    const chance = isle({ left: 0, goal: 'plan', evalTurns: 1 });
    expect(at(chance)).toBe('speed / special:expiring');
    expect(at(chance, 1, { energy: 40 })).toBe('speed / special:expiring');
    expect(at(chance, 1, { mood: 'bad' })).toBe('outing:low / speed');
  });
  it('실패도 체력 소모도 없어, 체력이 50 이하여도 휴식보다 먼저다. 의욕이 낮으면 외출이 먼저다', () => {
    const low = (read: Read) => at({ ...read, failRate: 16 }, 1, { energy: 40 });
    expect(low(isle())).toBe('special:friendship / outing:energy');
    expect(low(isle({}, { friends: 1 }))).toBe('outing:energy / rest:energy');
    expect(at(isle(), 1, { mood: 'bad' })).toBe('outing:low / special:friendship');
  });
  it('체력과 의욕이 모두 낮아도 외출이 먼저다', () => {
    const both = (read: Read) => at({ ...read, failRate: 16 }, 1, { energy: 40, mood: 'bad' });
    expect(both(isle())).toBe('outing:low / special:friendship');
    expect(both(isle({}, { friends: 1 }))).toBe('outing:energy / rest:energy');
    const chance = isle({ left: 0, goal: 'plan', evalTurns: 1 }, { state: 'none' });
    expect(at(chance, 1, { energy: 40, mood: 'bad' })).toBe('outing:low / speed');
  });
  it('체력이 낮으면 실패율이 높은 훈련은 우정이 많거나 계획을 채워도 앞에 두지 않는다', () => {
    const low = { energy: 40 };
    expect(at({ ...isle(), failRate: 40 }, 4, low)).toBe('special:friendship / outing:energy');
    const chance = isle({ left: 0, goal: 'plan', evalTurns: 1 }, { state: 'none' });
    const two = [
      press('speed', 0, { ...chance, failRate: 38 }),
      press('wit', 1, isle({ gain: 10, left: 80, goal: 'plan', evalTurns: 1 }, { state: 'none' })),
    ];
    expect(plan(input('mujinto', low, two, { races: [] }))).toMatch(/^wit /);
    // 평가회가 빠듯해 휴식을 빼도, 위험한 훈련을 대신 내지 않는다
    const tight = isle({ gain: 50, left: 400, goal: 'plan', evalTurns: 3 });
    expect(at({ ...tight, failRate: 40 }, 1, low)).toBe('special:friendship / rest:energy');
    const none = { ...tight, islandSpecial: undefined };
    const pair = [
      press('speed', 1, { ...none, failRate: 2 }),
      press('power', 3, { ...none, failRate: 40 }),
    ];
    expect(plan(input('mujinto', low, pair, { races: [] }))).toBe('speed / -');
    // 쉬라고 할 때는 계획을 채우는 훈련도 함께 보인다
    expect(at({ ...chance, failRate: 38 }, 1, { ...low, turn: 20 })).toBe('rest:energy / speed');
    expect(at({ ...chance, failRate: 38 }, 1, low)).toBe('outing:energy / speed');
  });
  it('체력을 몰라도 실패율이 높은 훈련은 섬 특훈보다 먼저 두지 않는다', () => {
    const none = { energy: null };
    const chance = isle({ left: 0, goal: 'plan', evalTurns: 1 });
    expect(at({ ...chance, failRate: 38 }, 1, none)).toBe('special:expiring / speed');
    const two = [press('power', 4, { ...isle(), failRate: 16 }), press('speed', 1, isle())];
    expect(plan(input('mujinto', none, two, { races: [] }))).toMatch(/^special:friendship /);
  });
  it('체력도 실패율도 모르는 훈련의 우정은 섬 특훈을 밀어내지 않는다(D416)', () => {
    const none = { energy: null };
    const four = (failRate: number | null) => at({ ...isle(), failRate }, 4, none);
    expect(four(null)).toMatch(/^special:friendship /);
    // 체력이 넉넉한 것을 알면 전과 같다: 못 읽은 훈련을 다시 눌러 보라고 한다
    expect(at({ ...isle(), failRate: null }, 4)).toBe('press:speed / special:spare');
    // 실패율을 읽었으면 우정이 더 많은 훈련이 먼저다
    expect(four(0)).toBe('speed / special:spare');
    // 계획을 채울 마지막 훈련은 실패율을 못 읽었어도 섬 특훈에 밀리지 않고, 다시 눌러 보라고 한다
    const chance = isle({ left: 0, goal: 'plan', evalTurns: 1 });
    expect(at({ ...chance, failRate: null }, 1, none)).toBe('press:speed / special:expiring');
  });
  it('안 눌러 본 우정 훈련이 있어도 특훈권이 곧 버려진다는 것을 먼저 알린다', () => {
    const lit = { ...isle(DONE), friendshipButtons: [true, false, false, false, true] };
    const near = { ...lit, ...isle({ left: 90 }) };
    expect(at(near, 1, { mood: 'bad' })).toBe('outing:low / special:expiring');
    expect(at(lit, 1, { turn: 36, mood: 'bad' })).toBe('outing:low / special:camp');
    expect(at(lit, 1, { turn: 36 })).toBe('special:camp / press:wit');
  });
  it('훈련의 우정을 덜 읽었어도 3명 이상인 섬 특훈을 막지 않는다. 읽은 것이 더 많을 때만 뒤로 둔다', () => {
    const read = press('speed', 3, isle());
    const hidden = { ...read, partners: [], friendshipButtons: [true, false, false, false, false] };
    expect(plan(input('mujinto', {}, [hidden], { races: [] }))).toBe('special:friendship / speed');
    // 단추의 테두리도 가려 우정 훈련인지조차 모르는 때
    const covered = {
      ...isle(),
      partners: [{ ...read.partners![0]!, friendship: undefined }],
      friendshipButtons: [null, false, false, false, false],
    };
    expect(at(covered)).toContain('special:friendship');
  });
  it('없거나 잠겼거나 모르거나, 시나리오나 우정을 껐으면 말하지 않는다', () => {
    for (const state of ['none', 'locked'] as const)
      expect(at(isle({ left: 0 }, { state }))).not.toContain('special');
    expect(at({ ...isle(), islandSpecial: undefined })).not.toContain('special');
    expect(at(isle(), 1, {}, 'scenario')).toBe('speed / -');
    expect(at(isle(), 1, {}, 'bond')).not.toContain('special');
    expect(at(isle({ left: 0 }), 1, {}, 'bond')).toContain('special:expiring');
    // 못 읽은 배지는 앞서 누른 훈련에서 읽은 것을 쓴다
    const two = (...friends: (number | null)[]) =>
      plan(
        input(
          'mujinto',
          {},
          friends.map((n, k) => press(STATS[k]!, 0, isle({}, { friends: n }))),
        ),
      );
    expect(two(3, null)).toContain('special:friendship');
    expect(two(null, null)).not.toContain('special');
  });
});
