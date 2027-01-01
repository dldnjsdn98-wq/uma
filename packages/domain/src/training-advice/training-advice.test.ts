import { describe, expect, it } from 'vitest';
import type { TrainingEventsFile } from '@uma/schema/data';
import {
  buildEventIndex,
  buildSkillDictionary,
  replay,
  type TrainingState,
} from '../training/index.ts';
import type { BudgetSkills } from '../budget/index.ts';
import { CAMP_READY_ENERGY, FAIL_ENERGY } from './limits.ts';
import {
  ADVICE_GROUPS,
  trainingAdvice,
  type AdviceGroup,
  type AdviceInput,
  type AdviceTurn,
} from './index.ts';

const turn = (x: Partial<AdviceTurn> = {}): AdviceTurn => ({
  turn: 30,
  turnsLeft: 5,
  stats: [600, 500, 550, 300, 400],
  skillPt: 0,
  mood: 'good',
  energy: 80,
  ...x,
});
const state = (x: Partial<TrainingState> = {}): TrainingState => ({ ...replay([]), ...x });
const targets = { speed: 1850, stamina: 1200, power: 1700, guts: 1300, wit: 1300 };
const input = (x: Partial<AdviceInput> = {}): AdviceInput => ({
  state: state(),
  turn: turn(),
  scenarioId: 'ura',
  trainee: '109701',
  runnerCardId: '109701',
  targetStats: null,
  gradeOf: () => null,
  skills: null,
  tiers: null,
  events: null,
  ...x,
});
/** 위에서부터: 파이널즈의 스킬 구입, 추천, 대안, 알림 */
const listOf = (i: AdviceInput, off?: ReadonlySet<AdviceGroup>) => {
  const { first, pick, alt, notes } = trainingAdvice(i, off);
  return [first, pick, alt, ...notes].filter((a) => a != null);
};
const kinds = (x: Partial<AdviceInput>) => listOf(input(x)).map((a) => a.kind);

describe('체력', () => {
  it('실패 확률이 생기는 50부터 휴식을 권한다', () => {
    expect(FAIL_ENERGY).toBe(50);
    expect(listOf(input({ turn: turn({ energy: 50 }) }))).toEqual([
      { kind: 'rest', why: 'energy', energy: 50, minFail: null },
    ]);
    expect(kinds({ turn: turn({ energy: 0 }) })).toEqual(['rest']);
    expect(kinds({ turn: turn({ energy: 51 }) })).toEqual([]);
  });
  it('체력이나 시기를 모르거나 레이스 날이면 말하지 않는다. 파이널즈의 훈련하는 턴에는 말한다(D495)', () => {
    for (const x of [{ energy: null }, { turn: 0 }, { turnsLeft: 0 }, { turn: 73, turnsLeft: 0 }])
      expect(kinds({ turn: turn({ energy: 20, mood: 'bad', ...x }) })).not.toContain('rest');
    expect(kinds({ turn: turn({ energy: 20, turn: 73 }) })).toContain('rest');
    expect(kinds({ turn: null })).toEqual([]);
  });
  it('개선문은 휴식·외출을 권하지 않는 시나리오다', () => {
    expect(kinds({ scenarioId: 'larc', turn: turn({ energy: 20, mood: 'worst' }) })).toEqual([]);
  });
});

describe('합숙 전(6월)', () => {
  it('클래식·시니어 6월에 체력이 70 이하면 알린다', () => {
    expect(CAMP_READY_ENERGY).toBe(70);
    for (const t of [35, 36, 59, 60])
      expect(kinds({ turn: turn({ turn: t, energy: 70 }) })).toEqual(['rest']);
    for (const t of [11, 12, 34, 37, 58, 61])
      expect(kinds({ turn: turn({ turn: t, energy: 70 }) })).toEqual([]);
    expect(kinds({ turn: turn({ turn: 36, energy: 71 }) })).toEqual([]);
    expect(kinds({ turn: turn({ turn: 36, energy: null }) })).toEqual([]);
  });
  it('합숙을 확인한 시나리오에서만. 모르거나 확인하지 못했으면 말하지 않는다', () => {
    for (const scenarioId of [null, 'onsen', 'mecha'])
      expect(kinds({ scenarioId, turn: turn({ turn: 36, energy: 60 }) })).toEqual([]);
  });
});

describe('의욕', () => {
  it('저조·최악만. 체력도 낮으면 휴식이 먼저, 외출이 대안이다', () => {
    expect(listOf(input({ turn: turn({ mood: 'bad' }) }))).toEqual([
      { kind: 'outing', why: 'low', mood: 'bad' },
    ]);
    expect(kinds({ turn: turn({ mood: 'normal' }) })).toEqual([]);
    expect(kinds({ turn: turn({ mood: null }) })).toEqual([]);
    expect(kinds({ turn: turn({ mood: 'worst', energy: 30 }) })).toEqual(['rest', 'outing']);
  });
  it('7~8월: 합숙이면 휴식으로, 합숙인지 모르면 말하지 않는다', () => {
    const july = turn({ turn: 37, mood: 'bad' });
    expect(listOf(input({ turn: july }))).toMatchObject([{ kind: 'rest', why: 'mood' }]);
    expect(kinds({ turn: july, scenarioId: null })).toEqual([]);
  });
});

describe('모자란 스탯', () => {
  it('목표까지 가장 많이 남은 순서로 둘', () => {
    expect(listOf(input({ targetStats: targets }))).toEqual([
      {
        kind: 'stat-gap',
        first: { stat: 'speed', value: 600, target: 1850, gap: 1245, coming: 5 },
        second: { stat: 'power', value: 550, target: 1700, gap: 1145, coming: 5 },
      },
    ]);
  });
  it('목표의 주자가 아니거나 모르면 말하지 않는다', () => {
    for (const x of [
      { trainee: '100101' },
      { trainee: null },
      { runnerCardId: null },
      { trainee: null, runnerCardId: null },
    ])
      expect(kinds({ targetStats: targets, ...x })).toEqual([]);
  });
  it('공략이나 스탯이 없으면 말하지 않는다. 목표가 없는 스탯은 못 읽어도 된다', () => {
    expect(kinds({ targetStats: null })).toEqual([]);
    const unread = turn({ stats: [600, 500, 550, null, 400] });
    expect(kinds({ targetStats: targets, turn: unread })).toEqual([]);
    expect(kinds({ targetStats: { ...targets, guts: null }, turn: unread })).toEqual(['stat-gap']);
    const none = { speed: null, stamina: null, power: null, guts: null, wit: null };
    expect(kinds({ targetStats: none })).toEqual([]);
  });
  it('모두 채웠으면 말하지 않고, 하나만 남았으면 하나만', () => {
    const at = (speed: number) => turn({ stats: [speed, 1200, 1700, 1300, 1300] });
    expect(kinds({ targetStats: targets, turn: at(1850) })).toEqual([]);
    expect(listOf(input({ targetStats: targets, turn: at(1800) }))).toMatchObject([
      { first: { stat: 'speed', gap: 45 }, second: null },
    ]);
    // 육성 끝에 들어올 것으로 채워지면 모자라지 않다
    expect(kinds({ targetStats: targets, turn: at(1845) })).toEqual([]);
  });
});

const skills = buildSkillDictionary([
  { id: '1', name: '필수', cost: 200 },
  { id: '2', name: '핵심', cost: 100 },
  { id: '3', name: '보통', cost: 50 },
]);
const tiers: BudgetSkills = {
  byId: (id) => skills.byId(id),
  family: (id) => [id],
  lower: () => [],
};
const gradeOf = (id: string) => (({ 1: 'required', 2: 'core', 3: 'nice' }) as const)[+id] ?? null;
const hint = (skillId: string, x = {}) => ({
  skillId,
  hintLv: 1,
  sources: [],
  uncertain: false,
  manual: false,
  ...x,
});
const withHints = (...hs: ReturnType<typeof hint>[]) =>
  state({ hints: Object.fromEntries(hs.map((h) => [h.skillId, h])) });

describe('스킬 구입', () => {
  const buy = { state: withHints(hint('1'), hint('2'), hint('3')), skills, tiers, gradeOf };
  it('함께 살 수 있는 핵심 스킬만, 필수 먼저', () => {
    const names = (skillPt: number) =>
      listOf(input({ ...buy, turn: turn({ skillPt }) })).flatMap((a) =>
        a.kind === 'buy-skills' ? a.names : [],
      );
    expect(names(1000)).toEqual(['필수', '핵심']);
    // Lv1 할인 10%: 180 + 90
    expect(names(269)).toEqual(['필수']);
    expect(names(270)).toEqual(['필수', '핵심']);
    expect(names(100)).toEqual(['핵심']);
    expect(names(89)).toEqual([]);
  });
  it('Pt·스킬 계열·목표가 없거나, 애매하거나, 이미 얻었으면 말하지 않는다', () => {
    const rich = turn({ skillPt: 1000 });
    expect(kinds({ ...buy, turn: turn({ skillPt: null }) })).toEqual([]);
    expect(kinds({ ...buy, turn: rich, tiers: null })).toEqual([]);
    expect(kinds({ ...buy, turn: rich, gradeOf: () => null })).toEqual([]);
    expect(kinds({ ...buy, turn: rich, state: withHints(hint('1', { uncertain: true })) })).toEqual(
      [],
    );
    const got = { ...withHints(hint('1')), acquired: { 1: { acquired: true, manual: false } } };
    expect(kinds({ ...buy, turn: rich, state: got })).toEqual([]);
  });
  it('상위 단계 비용에 든 하위 단계를 두 번 세지 않고, 상위를 얻었으면 하위는 권하지 않는다', () => {
    // 2(핵심, 100)의 상위 단계가 1(필수, 200)이라고 둔다. Lv1: 1은 180 + 90
    const family: BudgetSkills = { ...tiers, lower: (id) => (id === '1' ? ['2'] : []) };
    const both = { ...buy, tiers: family, state: withHints(hint('1'), hint('2')) };
    const names = (skillPt: number, gradeOf2 = gradeOf) =>
      listOf(input({ ...both, gradeOf: gradeOf2, turn: turn({ skillPt }) })).flatMap((a) =>
        a.kind === 'buy-skills' ? a.names : [],
      );
    expect(names(270)).toEqual(['필수']);
    expect(names(269)).toEqual(['핵심']);
    // 하위를 먼저 고르는 순서(둘 다 핵심)여도 함께 270이면 산다
    expect(names(270, () => 'core' as never)).toEqual(['필수']);
    const got = { ...both.state, acquired: { 1: { acquired: true, manual: false } } };
    expect(kinds({ ...both, state: got, turn: turn({ skillPt: 1000 }) })).toEqual([]);
  });
  it('배운 스킬의 수만큼 강해지는 카드가 있으면 먼저 배울 것을 고른다. 살 것은 그대로다', () => {
    const detail = (type: number) => ({ groups: [{ effects: [{ type, value: 1 }] }] }) as never;
    const card = {
      supportId: 's',
      skill: 'speed',
      maxSkills: 3,
      unlockLevel: 30,
      bonus: { kind: 'wit', perSkill: 1, max: 3 },
    } as const;
    const skillBonus = {
      cards: [card],
      index: {
        byId: (id: string) => ({ id, kind: id === 'e3' ? 'evolved' : 'normal' }),
        upper: () => [],
      } as never,
      // 1(필수)은 회복, 2(핵심)와 3(있으면 좋음)은 속도
      detailOf: (id: string) => detail(id === '1' ? 9 : 27),
    };
    const at = (t: number, x = {}) =>
      listOf(input({ ...buy, skillBonus, turn: turn({ turn: t, skillPt: 1000 }), ...x })).find(
        (a) => a.kind === 'buy-skills',
      );
    expect(at(30)).toMatchObject({
      names: ['필수', '핵심'],
      early: { card, names: ['핵심'], learned: null },
    });
    // 이어받은 육성이면 그 전에 배운 스킬이 더 있을 수 있다(T29)
    const got = { 3: { acquired: true, manual: false } };
    const learned = { ...buy.state, acquired: got };
    const april = { turn: 32, dateText: '클래식급 4월 후반' } as never;
    expect(at(30, { state: learned })).toMatchObject({ early: { learned: { more: false } } });
    expect(at(30, { state: { ...learned, turns: [april] } })).toMatchObject({
      early: { learned: { count: 1, more: true } },
    });
    expect(at(73)).not.toHaveProperty('early');
    // 핵심에 그 종류가 없으면 카드만 알린다
    const none = at(30, { gradeOf: (id: string) => (id === '1' ? 'required' : 'nice') });
    expect(none).toMatchObject({ names: ['필수'], bonusCards: [card] });
    expect(none).not.toHaveProperty('early');
    // 필수를 살 Pt가 모자라면 핵심을 먼저 사라고 하지 않는다
    const short = at(30, { turn: turn({ turn: 30, skillPt: 100 }) });
    expect(short).toMatchObject({ names: ['핵심'] });
    expect(short).not.toHaveProperty('early');
    // 진화한 스킬은 카드가 세는지 몰라 진화 전 스킬로 세지 않는다
    const acquired = { e3: { acquired: true, manual: false } };
    const evolved = at(30, {
      state: { ...buy.state, acquired },
      tiers: {
        ...tiers,
        byId: (id: string) =>
          id === 'e3'
            ? { id, name: '진화', cost: 0, evolvesFrom: { skillId: '3' } }
            : tiers.byId(id),
      },
    });
    expect(evolved).toMatchObject({
      early: { names: ['핵심'], learned: { count: 0, more: true } },
    });
  });
  it('파이널즈에서는 스탯보다 먼저', () => {
    const at = (t: number) =>
      kinds({ ...buy, targetStats: targets, turn: turn({ turn: t, skillPt: 1000 }) });
    expect(at(30)).toEqual(['stat-gap', 'buy-skills']);
    expect(at(73)).toEqual(['buy-skills', 'stat-gap']);
  });
});

describe('진화시킨 스킬(D227)', () => {
  /** e1 = 스킬 1을 진화시킨 것 */
  const evolved = {
    ...tiers,
    byId: (id: string) =>
      id === 'e1' ? { id, name: '진화', cost: 0, evolvesFrom: { skillId: '1' } } : tiers.byId(id),
  } as BudgetSkills;
  it('바탕 스킬을 사라고 하지 않는다', () => {
    const x = {
      state: withHints(hint('1')),
      skills,
      tiers: evolved,
      gradeOf,
      turn: turn({ skillPt: 1000 }),
    };
    expect(kinds(x)).toEqual(['buy-skills']);
    const acquired = { e1: { acquired: true, manual: false } };
    expect(kinds({ ...x, state: { ...x.state, acquired } })).toEqual([]);
  });
});

describe('남은 핵심 이벤트', () => {
  const file = (skillId: string) =>
    ({
      items: [
        {
          id: `e${skillId}`,
          nameKo: `이벤트${skillId}`,
          step: null,
          choices: [
            {
              index: 0,
              label: 'a',
              kind: 'choice',
              outcomes: [
                { when: null, rewards: [{ type: 'skillHint', skillId, nameKo: '' }], raw: [] },
              ],
            },
          ],
        },
      ],
    }) as unknown as TrainingEventsFile;
  const events = buildEventIndex({
    supports: [
      { id: 's1', file: file('1') },
      { id: 's3', file: file('3') },
      { id: 'other', file: file('2') },
    ],
  });
  const deck = { ...state().deck, supports: ['s1', 's3'] };
  const base = { state: state({ deck }), events, skills, gradeOf };
  it('덱의 카드가 핵심 스킬을 줄 때만. 화면 값이 없어도 된다', () => {
    expect(listOf(input({ ...base, turn: null }))).toEqual([
      { kind: 'key-events', supportId: 's1', names: ['필수'] },
    ]);
    expect(kinds({ ...base, state: state() })).toEqual([]);
    expect(kinds({ ...base, gradeOf: () => null })).toEqual([]);
    expect(kinds({ ...base, events: null })).toEqual([]);
  });
  it('이미 본 이벤트, 이미 얻은 스킬, 파이널즈는 뺀다', () => {
    const seen = { e1: { eventId: 'e1', at: 1, key: null } };
    expect(kinds({ ...base, state: state({ deck, seen }) })).toEqual([]);
    const acquired = { 1: { acquired: true, manual: true } };
    expect(kinds({ ...base, state: state({ deck, acquired }) })).toEqual([]);
    expect(kinds({ ...base, turn: turn({ turn: 75 }) })).toEqual([]);
  });
  it('못 읽었어도 뒤 단계를 보았으면 지나간 이벤트다. 못 받은 힌트와 같은 판정(D226)', () => {
    // 서포트 20009의 연속 이벤트와 같은 모양: 1단계만 코너 회복○를 준다
    const CORNER = '200352';
    const chain = [
      { ...file(CORNER).items[0]!, id: 'c1', step: 1 },
      { ...file('201242').items[0]!, id: 'c2', step: 2 },
    ];
    const [first, second] = chain;
    const index = buildEventIndex({
      supports: [{ id: '20009', file: { items: chain } as unknown as TrainingEventsFile }],
    });
    const at = (seen: TrainingState['seen'], reads: TrainingState['reads'] = {}) =>
      listOf(
        input({
          state: state({ deck: { ...state().deck, supports: ['20009'] }, seen, reads }),
          events: index,
          skills: buildSkillDictionary([{ id: CORNER, name: '코너 회복○', cost: 170 }]),
          gradeOf: (id) => (id === CORNER ? 'core' : null),
        }),
      );
    const left = [{ kind: 'key-events', supportId: '20009', names: ['코너 회복○'] }];
    expect(at({})).toEqual(left);
    expect(at({ [second!.id]: { eventId: second!.id, at: 1, key: null } })).toEqual([]);
    expect(at({ [first!.id]: { eventId: first!.id, at: 1, key: null } })).toEqual([]);
    // 읽은 2단계가 확실하지 않아도 남았다고 하지 않는다
    const unsure = { [second!.id]: { eventId: second!.id, at: 1, key: 'e1' } };
    expect(at(unsure, { [second!.id]: { sure: false, got: [] } } as never)).toEqual([]);
  });
  it('알림은 추천 아래, 끝난 육성은 없음', () => {
    const all = { ...base, targetStats: targets, turn: turn({ energy: 30 }) };
    expect(kinds(all)).toEqual(['rest', 'stat-gap', 'key-events']);
    expect(kinds({ ...all, state: state({ deck, ended: true }) })).toEqual([]);
  });
});

describe('종류별로 끄기', () => {
  it('끈 종류는 추천과 알림에서 모두 빠지고, 모두 끄면 없다', () => {
    const x = input({
      state: withHints(hint('2')),
      skills,
      tiers,
      gradeOf,
      targetStats: targets,
      turn: turn({ energy: 30, skillPt: 1000 }),
    });
    const kinds = (...off: AdviceGroup[]) => listOf(x, new Set(off)).map((a) => a.kind);
    expect(kinds()).toEqual(['rest', 'stat-gap', 'buy-skills']);
    expect(kinds('stats')).toEqual(['rest', 'buy-skills']);
    expect(kinds('condition')).toEqual(['stat-gap', 'buy-skills']);
    expect(kinds('condition', 'skills')).toEqual(['stat-gap']);
    expect(kinds('compare')).toEqual(kinds());
    expect(kinds(...ADVICE_GROUPS)).toEqual([]);
  });
  it('파이널즈의 스킬 구입도 스킬 구입으로 끈다', () => {
    const x = input({
      state: withHints(hint('2')),
      skills,
      tiers,
      gradeOf,
      turn: turn({ turn: 73, skillPt: 1000 }),
    });
    expect(listOf(x)).toHaveLength(1);
    expect(listOf(x, new Set(['skills']))).toEqual([]);
  });
});
