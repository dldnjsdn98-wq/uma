/** 스킬 Pt(TRN-13): 모자란 양과, 모자랄 때 훈련과 레이스의 이유가 되는지 */
import { describe, expect, it } from 'vitest';
import type { Race } from '@uma/schema/data';
import type { BudgetSkills } from '../budget/index.ts';
import { buildSkillDictionary, replay, type StatName } from '../training/index.ts';
import {
  pointGap,
  trainingAdvice,
  type AdviceGroup,
  type AdviceInput,
  type AdviceTurn,
  type TrainingMenuRead,
  type TurnChoice,
} from './index.ts';

const skills = buildSkillDictionary([
  { id: '1', name: '필수', cost: 200 },
  { id: '2', name: '핵심', cost: 100 },
  { id: '3', name: '보통', cost: 50 },
  { id: '4', name: '코너 회복×', cost: 50 },
  { id: '5', name: '비용 모름', cost: null },
]);
/** 1은 2의 상위 단계 */
const tiers: BudgetSkills = {
  byId: (id) => skills.byId(id),
  family: (id) => (id === '1' || id === '2' ? ['1', '2'] : [id]),
  lower: (id) => (id === '1' ? ['2'] : []),
};
const gradeOf = (id: string) =>
  (({ 1: 'required', 2: 'core', 3: 'nice', 5: 'core' }) as const)[+id] ?? null;
const held = (...ids: string[]) => ({
  ...replay([]),
  hints: Object.fromEntries(
    ids.map((skillId) => [
      skillId,
      { skillId, hintLv: 1, sources: [], uncertain: false, manual: false },
    ]),
  ),
});
const learned = (id: string) => ({ acquired: { [id]: { acquired: true, manual: false } } });

describe('모자란 스킬 Pt', () => {
  const gap = (skillPt: number | null, ids: string[], x: object = {}) =>
    pointGap({ state: held(...ids), skills, tiers, gradeOf, skillPt, ...x });
  it('힌트를 받은 필수·핵심 스킬을 모두 사는 값에서 지금 Pt를 뺀다. Lv1은 10%, 상태 할인은 많으면 10%다', () => {
    expect(gap(50, ['2'])).toBe(30);
    expect(gap(80, ['2'])).toBe(0);
    expect(gap(500, ['2'])).toBe(0);
    // 정해진 이벤트로 들어올 Pt까지 쓰고도 모자란 만큼
    expect(gap(50, ['2'], { coming: 20 })).toBe(10);
    expect(gap(50, ['2'], { coming: 540 })).toBe(0);
    expect(gap(0, ['3'])).toBe(0);
    expect(gap(0, [])).toBe(0);
  });
  it('상위 단계의 비용에 든 하위 단계를 두 번 세지 않는다', () => {
    expect(gap(0, ['1', '2'])).toBe(240);
    expect(gap(0, ['2', '1'])).toBe(240);
    // 하위의 힌트가 없으면 제값이 든다
    expect(gap(0, ['1'])).toBe(250);
  });
  it('배운 스킬과 애매한 힌트는 빼고, 비용이나 Pt를 모르면 모른다고 한다', () => {
    expect(gap(0, ['2'], { state: { ...held('2'), ...learned('2') } })).toBe(0);
    const state = held('2');
    state.hints['2'] = { ...state.hints['2']!, uncertain: true };
    expect(gap(0, ['2'], { state })).toBe(0);
    expect(gap(null, ['2'])).toBeNull();
    expect(gap(0, ['2', '5'])).toBeNull();
    expect(gap(0, ['2'], { tiers: null })).toBeNull();
  });
  it('인자작이면 등급을 보지 않고, 뺀 스킬과 불리한 스킬은 넣지 않는다', () => {
    const factorRun = { factorRun: true };
    expect(gap(0, ['3', '4'], factorRun)).toBe(40);
    expect(gap(0, ['3', '2'], { ...factorRun, excluded: new Set(['3']) })).toBe(80);
  });
});

const STATS: StatName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];
const G1 = {
  id: '1',
  nameKo: 'G1',
  grade: 'G1',
  terrain: 'turf',
  distance: 1600,
  schedule: [{ year: 2, month: 3, half: 2 }], // 30턴
} as unknown as Race;
const press = (selected: StatName, gain: number, skillPt: number, x = {}): TrainingMenuRead => ({
  selected,
  gains: STATS.map((s) => (s === selected ? gain : 0)),
  skillPt,
  failRate: 0,
  partners: [],
  friendshipButtons: STATS.map(() => false),
  hintButtons: STATS.map(() => false),
  ...x,
});
const plan = (
  menus: TrainingMenuRead[],
  x: Partial<AdviceInput> = {},
  t: Partial<AdviceTurn> = {},
  ...off: AdviceGroup[]
) => {
  const input: AdviceInput = {
    state: held('2'),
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
    targetStats: { speed: 1200, stamina: 1200, power: null, guts: null, wit: null },
    gradeOf,
    skills,
    tiers,
    events: null,
    menus,
    races: [G1],
    aptitudes: { turf: 7, dirt: 1, short: 5, mile: 7, middle: 6, long: 1 },
    ...x,
  };
  return trainingAdvice(input, new Set(off));
};
const short = (c: TurnChoice | null) =>
  !c ? '-' : c.kind === 'training' ? c.facts.stat : 'why' in c ? `${c.kind}:${c.why}` : c;
const brief = (...a: Parameters<typeof plan>) => {
  const { pick, alt } = plan(...a);
  return `${short(pick)} / ${short(alt)}`;
};
const RICH = { skillPt: 80 };

describe('본육성의 훈련', () => {
  /** 목표가 없는 스탯만 오르는 두 훈련 */
  const none = [press('guts', 20, 4), press('wit', 10, 9)];
  it('채울 스탯이 없으면 Pt가 모자랄 때만 Pt가 많은 훈련이다', () => {
    expect(brief(none)).toBe('wit / -');
    expect(plan(none).pick).toMatchObject({ fillsMost: 'skillPt', facts: { needPt: 80 } });
    expect(brief(none, {}, RICH)).toBe('- / -');
    // Pt를 모르거나, 목표 스탯을 쓸 수 없을 때
    expect(brief(none, {}, { skillPt: null })).toBe('- / -');
    expect(brief(none, { targetStats: null })).toBe('wit / -');
    expect(brief(none.slice(1))).toBe('- / -');
  });
  it('스탯이 먼저다: 많이 채우는 훈련이 추천이고, Pt가 많은 훈련은 대안이다. 같이 채우면 Pt로 고른다', () => {
    const two = [press('speed', 20, 4), press('wit', 10, 9)];
    expect(brief(two)).toBe('speed / wit');
    expect(plan(two).alt).toMatchObject({ versus: { better: 'skillPt', by: 5, worse: 'fill' } });
    expect(brief([press('speed', 20, 4), press('stamina', 20, 9)])).toMatch(/^stamina /);
  });
  it('우정·힌트의 순서와 실패율의 기준은 그대로다', () => {
    const friend = {
      partners: [{ type: 'guts', bond: 90, band: 'orange', hint: false, friendship: true }],
      friendshipButtons: STATS.map((s) => s === 'guts'),
    };
    const lit = { friendshipButtons: friend.friendshipButtons };
    expect(brief([press('guts', 20, 4, friend), press('wit', 10, 9, lit)])).toMatch(/^guts /);
    const risky = [press('guts', 20, 4), press('wit', 10, 9, { failRate: 30 })];
    expect(brief(risky)).toMatch(/^guts /);
    expect(
      brief(
        none.map((r) => ({ ...r, failRate: 30 })),
        {},
        { energy: 40 },
      ),
    ).toBe('rest:energy / -');
    // 체력을 못 읽었어도 실패율이 높으면 Pt만으로 권하지 않는다
    const unsafe = none.map((r) => ({ ...r, failRate: 35 }));
    expect(brief(unsafe, {}, { energy: null })).toBe('- / -');
  });
  it('본육성은 Pt만 이유인 훈련을 다른 이유가 있는 훈련보다, 체력이 낮으면 휴식보다 뒤에 둔다', () => {
    const safe = press('wit', 10, 9);
    const fills = press('speed', 20, 4, { failRate: 12 });
    expect(brief([fills, safe])).toMatch(/^speed /);
    expect(brief(none, {}, { energy: 35 })).toBe('rest:energy / wit');
    const factor = { factorRun: true };
    expect(brief(none, factor, { energy: 35 })).toBe('wit / rest:energy');
  });
  it('목표 스탯을 쓰는데 스탯이나 상승량을 못 읽었으면 Pt만 보고 고르지 않는다', () => {
    const two = [press('speed', 30, 4), press('wit', 10, 9)];
    expect(brief(two, {}, { stats: [300, null, 300, 300, 300] })).toBe('- / -');
    expect(brief([{ ...two[0]!, gains: [null, 0, 0, 0, 0] }, two[1]!])).toBe('- / -');
    // 목표의 주자가 아니면 목표 스탯이 없는 것이다
    expect(brief(two, { trainee: 'x' })).toBe('wit / -');
  });
  it('스킬 구입을 끄면 Pt를 이유로 쓰지 않는다', () => {
    expect(brief(none, {}, {}, 'skills')).toBe('- / -');
  });
});

describe('레이스', () => {
  const ura = { state: held('1', '2'), scenarioId: 'ura' };
  const none = [press('guts', 20, 4), press('wit', 10, 9)];
  it('채울 스탯도 없고 Pt가 모자라면 Pt가 이유다. 근거가 있는 시나리오에서만이다', () => {
    expect(brief(none, ura)).toBe('wit / race:points');
    for (const scenarioId of [null, 'grand-live', 'aoharu'])
      expect(brief(none, { scenarioId })).toBe('wit / -');
  });
  it('채울 스탯이 있거나 Pt가 넉넉하면 전과 같다', () => {
    const fills = [press('speed', 20, 4), press('wit', 10, 9)];
    expect(brief(fills, ura)).toBe('speed / race:weak');
    expect(brief(fills, ura, RICH)).toBe('speed / race:weak');
  });
  it('체력이 낮거나 합숙이면 없고, 목표의 팬 수가 먼저다', () => {
    expect(brief(none, ura, { energy: 50 })).not.toContain('points');
    const camp = { ...G1, schedule: [{ year: 2, month: 7, half: 2 }] } as unknown as Race;
    expect(brief(none, { ...ura, races: [camp] }, { turn: 38 })).not.toContain('points');
    const goal = { text: null, status: 'short' as const, fansLeft: 100 };
    expect(brief(none, ura, { goal })).toBe('race:goal / wit');
    // 뒤에 맞는 레이스가 더 있어도 Pt만 이유인 훈련보다는 먼저다
    const later = { ...G1, id: '2', schedule: [{ year: 2, month: 4, half: 1 }] } as unknown as Race;
    const races = { ...ura, races: [G1, later] };
    expect(brief(none, races, { goal })).toBe('race:goal / wit');
    expect(brief([press('speed', 20, 4), none[1]!], races, { goal })).toBe('speed / race:goal');
  });
});
