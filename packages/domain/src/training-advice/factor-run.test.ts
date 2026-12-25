/** 인자작의 추천과 출주표(TRN-13, 사용자 결정 2026-12-25) */
import { describe, expect, it } from 'vitest';
import type { Race } from '@uma/schema/data';
import {
  replay,
  type MissingHint,
  type SkillDictionary,
  type StatName,
} from '../training/index.ts';
import {
  compareTrainings,
  shortfalls,
  trainingAdvice,
  type AdviceGroup,
  type AdviceInput,
  type AdviceTurn,
  type TrainingMenuRead,
  type TurnChoice,
} from './index.ts';

const STATS: StatName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];
const race = (id: string, turn: number, x: Partial<Race> = {}) =>
  ({
    id,
    nameKo: `레이스${id}`,
    grade: 'G3',
    terrain: 'turf',
    distance: 1600,
    schedule: [{ year: 2, month: Math.floor((turn - 25) / 2) + 1, half: ((turn - 1) % 2) + 1 }],
    ...x,
  }) as unknown as Race;
/** 우정 n명, `!`가 뜬 훈련. hint = 누르면 보이는 것 */
const press = (
  selected: StatName,
  {
    friends = 0,
    hint = false,
    ...x
  }: Partial<TrainingMenuRead> & { friends?: number; hint?: boolean } = {},
): TrainingMenuRead => ({
  selected,
  gains: STATS.map((s) => (s === selected ? 10 : 0)),
  skillPt: 5,
  failRate: 0,
  partners: Array.from({ length: Math.max(friends, Number(hint)) }, (_, k) => ({
    type: selected,
    bond: 90,
    band: 'orange' as const,
    hint: hint && k === 0,
    friendship: k < friends,
  })),
  friendshipButtons: STATS.map((s) => s === selected && friends > 0),
  hintButtons: STATS.map((s) => s === selected && hint),
  ...x,
});
/** 눌러 본 훈련 모두에 같은 단추를 단다 */
const lights = (menus: TrainingMenuRead[], friend: StatName[], hint: StatName[]) =>
  menus.map((r) => ({
    ...r,
    friendshipButtons: STATS.map((s) => friend.includes(s)),
    hintButtons: STATS.map((s) => hint.includes(s)),
  }));
const miss = (skillId: string): MissingHint => ({
  skillId,
  cards: [],
  training: true,
  event: false,
  gone: false,
  planned: false,
  grade: null,
});
type Extra = Partial<AdviceInput> & { entries?: { turn: number; raceId: string }[] };
const input = (
  menus: TrainingMenuRead[],
  t: Partial<AdviceTurn> = {},
  { entries = [], ...x }: Extra = {},
): AdviceInput => ({
  state: { ...replay([]), deck: { ...replay([]).deck, supports: STATS as string[] }, entries },
  turn: {
    turn: 30,
    turnsLeft: 5,
    stats: [300, 300, 300, 300, 300],
    skillPt: 0,
    mood: 'good',
    energy: 90,
    ...t,
  },
  scenarioId: null,
  trainee: 't',
  runnerCardId: 't',
  targetStats: { speed: 1200, stamina: 1200, power: 1200, guts: null, wit: null },
  // 핵심은 k 하나
  gradeOf: (id) => (id === 'k' ? 'core' : null),
  skills: { byId: (id: string) => ({ id, name: `스킬${id}` }) } as unknown as SkillDictionary,
  tiers: null,
  events: null,
  menus,
  missing: ['a', 'b', 'k'].map(miss),
  support: (id) => ({
    type: id,
    hintSkills: id === 'speed' ? ['a', 'k'] : id === 'wit' ? ['b'] : [],
  }),
  races: [race('1', 30), race('2', 31, { terrain: 'dirt' })],
  aptitudes: { turf: 7, dirt: 1, short: 5, mile: 7, middle: 6, long: 1 },
  factorRun: true,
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
const MAIN = { factorRun: false };

describe('인자작', () => {
  it('목표 스탯을 쓰지 않는다: 모자란 스탯, 비교 표의 목표 칸, 훈련의 이유', () => {
    const menus = [press('stamina'), press('power')];
    const i = input(menus);
    expect(shortfalls({ ...i, ...MAIN })).toHaveLength(3);
    expect(shortfalls(i)).toBeNull();
    expect(compareTrainings(menus, shortfalls(i))!.most).toEqual([]);
    expect(trainingAdvice({ ...i, ...MAIN }).notes).toHaveLength(0);
    expect(trainingAdvice(input([])).notes).toEqual([]);
    expect(trainingAdvice(input([], {}, MAIN)).notes).toMatchObject([{ kind: 'stat-gap' }]);
    expect(trainingAdvice(i).pick).toMatchObject({ facts: { fill: null } });
  });
  it('필수·핵심이 아닌 힌트도 센다. 필수·핵심의 이름이 앞이다', () => {
    const wit = [press('wit', { hint: true })];
    expect(trainingAdvice(input(wit)).pick).toMatchObject({
      facts: { hint: { supportId: 'wit', names: ['스킬b'] } },
    });
    expect(plan(input(wit, {}, MAIN))).not.toContain('wit');
    expect(trainingAdvice(input([press('speed', { hint: true })])).pick).toMatchObject({
      facts: { hint: { names: ['스킬k', '스킬a'] } },
    });
    // 이미 받았거나 뺀 스킬은 못 받은 힌트에 없다
    expect(plan(input(wit, {}, { missing: [miss('a')] }))).toBe('- / -');
  });
  it('힌트가 우정 훈련보다 먼저고, 본육성은 우정 훈련이 먼저다', () => {
    const menus = lights(
      [press('speed', { hint: true }), press('stamina', { friends: 3 })],
      ['stamina'],
      ['speed'],
    );
    expect(plan(input(menus))).toBe('speed / stamina');
    expect(plan(input(menus, {}, MAIN))).toBe('stamina / speed');
  });
  it('누가 주는지 아는 힌트라고 우정 훈련을 겸한 힌트보다 앞세우지 않는다', () => {
    const vague = press('stamina', { friends: 3, hint: true });
    vague.partners = vague.partners!.map((p) => ({ ...p, type: null }) as never);
    const menus = lights(
      [press('speed', { hint: true }), vague],
      ['stamina'],
      ['speed', 'stamina'],
    );
    expect(trainingAdvice(input(menus)).pick).toMatchObject({ facts: { stat: 'stamina' } });
  });
  it('기믹이 추천이 되면 안 눌러 본 힌트가 대안에 남는다', () => {
    const menus = lights([press('guts')], ['stamina'], ['wit']);
    const gimmicks = [{ name: 'g', actions: [{ kind: 'outing' as const }] }];
    expect(plan(input(menus, { energy: 60 }, { gimmicks }))).toBe('outing:gimmick / press:wit');
    // 기믹이 안 눌러 본 힌트를 권하면 우정 훈련이 대안에 남는다
    const any = { gimmicks: [{ name: 'g', actions: [{ kind: 'training' as const }] }] };
    expect(plan(input(menus, { mood: 'bad' }, any))).toBe('press:wit / press:stamina');
  });
  it('실패율과 체력의 기준은 그대로다', () => {
    const menus = (failRate: number) =>
      lights(
        [press('speed', { hint: true, failRate }), press('stamina', { friends: 1 })],
        ['stamina'],
        ['speed'],
      );
    expect(plan(input(menus(5)))).toMatch(/^speed/);
    expect(plan(input(menus(30)))).toMatch(/^stamina/);
    const risky = [press('speed', { hint: true, failRate: 30 })];
    expect(plan(input(risky, { energy: 40 }))).toBe('rest:energy / speed');
  });
  it('힌트도 우정도 없으면 스킬 Pt가 많은 훈련이다. 하나만 눌러 봤으면 말하지 않는다', () => {
    const menus = [press('stamina', { skillPt: 4 }), press('guts', { skillPt: 9 })];
    expect(trainingAdvice(input(menus)).pick).toMatchObject({
      facts: { stat: 'guts' },
      fillsMost: 'skillPt',
    });
    expect(plan(input(menus.slice(1)))).toBe('- / -');
  });
  it('안 눌러 본 힌트는 힌트가 없는 훈련보다, 안 눌러 본 우정 훈련은 우정이 없는 훈련보다 먼저다', () => {
    const at = (menus: TrainingMenuRead[], friend: StatName[], hint: StatName[]) =>
      plan(input(lights(menus, friend, hint)));
    const friends = press('stamina', { friends: 2 });
    expect(at([friends], ['stamina'], ['wit'])).toBe('press:wit / stamina');
    expect(at([press('speed', { hint: true })], ['stamina'], ['speed'])).toBe(
      'speed / press:stamina',
    );
    expect(at([press('guts'), press('power')], ['stamina'], ['wit'])).toBe(
      'press:wit / press:stamina',
    );
    // 같은 훈련을 추천과 대안에 두 번 적지 않는다
    expect(at([press('guts')], ['wit'], ['wit'])).toBe('press:wit / -');
    // 우정 훈련이면서 `!`도 뜬 안 눌러 본 훈련은 추천에 힌트가 있어도 대안에 남는다
    const both = lights([press('speed', { hint: true })], ['wit'], ['speed', 'wit']);
    expect(plan(input(both, { mood: 'bad' }))).toBe('outing:low / press:wit');
    expect(plan(input(both))).toBe('speed / press:wit');
    // 실패율이 높은 훈련은 힌트가 있어도 안 눌러 본 훈련보다 먼저 두지 않는다
    const risky = lights([press('speed', { hint: true, failRate: 30 })], ['stamina'], ['speed']);
    expect(plan(input(risky))).toBe('press:stamina / speed');
    // 추천이 휴식이어도 안 눌러 본 힌트는 대안에 남는다
    const low = input(lights([press('guts', { failRate: 30 })], ['stamina'], ['wit']), {
      energy: 30,
    });
    expect(plan(low)).toBe('rest:energy / press:wit');
  });
  it('건설 계획의 마지막 기회는 힌트보다 먼저고, 힌트는 우정이 이유인 섬 특훈보다 먼저다', () => {
    const island = { gain: 50, goal: 'plan' as const, evalTurns: 1, done: false };
    const menus = lights(
      [
        press('speed', { hint: true, island: { ...island, left: 30 } }),
        press('guts', { island: { ...island, left: 0 } }),
      ],
      [],
      ['speed'],
    );
    expect(plan(input(menus, {}, { scenarioId: 'mujinto' }))).toMatch(/^guts /);
    const special = (hint: boolean) =>
      input(
        [press('speed', { hint: true, islandSpecial: { state: 'ready', friends: 3, hint } })],
        {},
        { scenarioId: 'mujinto' },
      );
    expect(plan(special(false))).toBe('speed / special:friendship');
    // 실패율을 못 읽은 훈련은 섬 특훈보다 먼저 두지 않는다
    const unread = special(false);
    unread.menus = unread.menus!.map((r) => ({ ...r, failRate: null }));
    expect(plan(unread)).toBe('special:friendship / speed');
    expect(plan(special(true))).toBe('special:friendship / speed');
  });
});

describe('출주표', () => {
  const entries = (...turns: number[]) => ({
    entries: turns.map((turn) => ({ turn, raceId: turn === 31 ? '2' : '1' })),
  });
  const friend = [press('speed', { friends: 3 })];

  it.each([true, false])(
    '언제나 추천이고, 없었다면 추천했을 행동이 대안이다(인자작 %s)',
    (factorRun) => {
      const at = (x: Extra, t: Partial<AdviceTurn> = {}) =>
        plan(input(friend, t, { factorRun, ...x }));
      expect(at(entries(30))).toBe('race:entry / speed');
      expect(at(entries(29, 31))).toBe('speed / -');
      expect(at(entries(30), { mood: 'bad' })).toBe('race:entry / outing:low');
      const tired = [press('speed', { failRate: 40 })];
      expect(plan(input(tired, { energy: 30 }, { factorRun, ...entries(30) }))).toBe(
        'race:entry / rest:energy',
      );
      // 기믹과 곧 잃는 섬 특훈보다도 먼저다
      expect(
        at(
          { ...entries(30), gimmicks: [{ name: 'g', actions: [{ kind: 'outing' }] }] },
          { energy: 60 },
        ),
      ).toBe('race:entry / outing:gimmick');
      const camp = [press('speed', { islandSpecial: { state: 'ready', friends: 0, hint: false } })];
      expect(
        plan(input(camp, { turn: 36 }, { factorRun, scenarioId: 'mujinto', ...entries(36) })),
      ).toBe('race:entry / special:camp');
    },
  );
  it('적성이나 등급으로 거르지 않고, 레이스 자료가 없어도 말한다', () => {
    const pick = (t: Partial<AdviceTurn>, x: Extra) => trainingAdvice(input([], t, x)).pick;
    expect(pick({ turn: 31 }, entries(31))).toMatchObject({ why: 'entry', name: '레이스2' });
    expect(pick({ turn: 31 }, { ...entries(31), races: [], aptitudes: null })).toMatchObject({
      why: 'entry',
      name: null,
    });
  });
  it('원래 레이스를 추천했을 턴이면 다른 행동이 대안이다', () => {
    const goal = { text: null, status: 'short' as const, fansLeft: 100 };
    expect(plan(input(friend, { goal }))).toBe('race:goal / speed');
    expect(plan(input(friend, { goal }, entries(30)))).toBe('race:entry / speed');
  });
  it('낮은 체력과 연속 출전을 알린다. 해마다 12월 후반에는 불이익이 없다', () => {
    const at = (t: Partial<AdviceTurn>, ...turns: number[]) =>
      trainingAdvice(input([], t, entries(...turns))).pick;
    expect(at({ energy: 50 }, 30)).toMatchObject({ lowEnergy: 50, streak: 'unknown' });
    expect(at({ energy: 51 }, 29, 30)).toMatchObject({ lowEnergy: null, streak: 'table' });
    expect(at({ energy: null, turn: 48 }, 47, 48)).toMatchObject({ lowEnergy: null, streak: null });
  });
  it('레이스 추천을 껐거나 레이스를 고를 수 없는 턴이면 나오지 않는다', () => {
    expect(plan(input(friend, {}, entries(30)), 'race')).toBe('speed / -');
    for (const t of [{ turnsLeft: 0 }, { turn: 74 }, { turn: 0 }, { turn: 10 }]) {
      const turn = t.turn ?? 30;
      expect(plan(input(friend, t, entries(turn)))).not.toContain('entry');
    }
    // 개선문의 원정 기간
    const larc = { scenarioId: 'larc', ...entries(37) };
    expect(plan(input(friend, { turn: 37 }, larc))).not.toContain('entry');
  });
});
