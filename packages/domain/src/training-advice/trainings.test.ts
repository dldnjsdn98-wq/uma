import { describe, expect, it } from 'vitest';
import type { TrainingPartner } from '@uma/schema/capture';
import type { MissingHint, SkillDictionary, StatName, TrainingState } from '../training/index.ts';
import { scenarioDeadline } from './scenario.ts';
import {
  ADVICE_GROUPS,
  compareTrainings,
  markComparison,
  scenarioPlan,
  trainingAdvice,
  type Advice,
  type AdviceGroup,
  type AdviceInput,
  type TrainingMenuRead,
  type TurnChoice,
} from './index.ts';

const face = (
  type: TrainingPartner['type'],
  band: TrainingPartner['band'] = 'blue',
  x: Partial<TrainingPartner> = {},
): TrainingPartner => ({ type, band, bond: 30, hint: false, ...x });
const read = (selected: StatName, x: Partial<TrainingMenuRead> = {}): TrainingMenuRead => ({
  selected,
  gains: [10, 0, 0, 0, 0],
  skillPt: 5,
  failRate: 0,
  ...x,
});

/** 스피드 둘, 파워·근성·지능·친구 하나씩 */
const DECK = ['sp1', 'sp2', 'pw', 'gu', 'wi', 'fr'];
const CARDS: Record<string, { type: string; hintSkills: string[] }> = {
  sp1: { type: 'speed', hintSkills: ['a'] },
  sp2: { type: 'speed', hintSkills: ['b'] },
  pw: { type: 'power', hintSkills: ['c', 'x'] },
  gu: { type: 'guts', hintSkills: ['x'] },
  wi: { type: 'wit', hintSkills: [] },
  fr: { type: 'friend', hintSkills: [] },
};
const GRADES: Record<string, 'required' | 'core'> = { a: 'required', b: 'core', c: 'core' };
const miss = (skillId: string, x: Partial<MissingHint> = {}): MissingHint => ({
  skillId,
  cards: [],
  training: true,
  event: false,
  gone: false,
  planned: false,
  grade: null,
  ...x,
});
const input = (menus: TrainingMenuRead[], x: Partial<AdviceInput> = {}): AdviceInput => ({
  state: {
    ended: false,
    turns: [],
    deck: { supports: DECK },
    acquired: {},
    hints: {},
    entries: [],
  } as never,
  turn: {
    turn: 20,
    turnsLeft: 5,
    stats: [100, 100, 100, 100, 100],
    skillPt: 0,
    mood: 'good',
    energy: 100,
  },
  scenarioId: 'mujinto',
  trainee: null,
  runnerCardId: null,
  targetStats: null,
  gradeOf: (id) => GRADES[id] ?? null,
  skills: { byId: (id: string) => ({ id, name: `스킬 ${id}` }) } as unknown as SkillDictionary,
  tiers: null,
  events: null,
  menus,
  missing: ['a', 'b', 'c', 'x'].map((id) => miss(id)),
  support: (id) => CARDS[id],
  ...x,
});
const at = (turn: number): Partial<AdviceInput> => ({ turn: { ...input([]).turn!, turn } });
/** 훈련의 근거를 읽기 쉬운 목록으로 */
const brief = (c: TurnChoice | Advice) => {
  if (c.kind !== 'training') return c;
  const { stat, failRate, friendship, friends, bond, bondMore, hint } = c.facts;
  return {
    kind: c.kind,
    stat,
    failRate,
    reasons: [
      ...(friendship ? [{ kind: 'friendship' as const, count: friends }] : []),
      ...(bond ? [{ kind: 'bond' as const, count: bond, more: bondMore }] : []),
      ...(hint ? [{ kind: 'hint' as const, ...hint }] : []),
    ],
  };
};
/** 추천, 대안, 알림 순 */
const advise = (menus: TrainingMenuRead[], x?: Partial<AdviceInput>, ...off: AdviceGroup[]) => {
  const { pick, alt, notes } = trainingAdvice(input(menus, x), new Set(off));
  return [pick, alt, ...notes].filter((c) => c != null).map(brief);
};
const buttons = (...stats: StatName[]) =>
  (['speed', 'stamina', 'power', 'guts', 'wit'] as const).map((s) => stats.includes(s));

describe('우정', () => {
  it('주황이 아닌 서포트가 2명 이상이면 쌓기를 권한다. 유형은 달라도 된다', () => {
    expect(advise([read('speed', { partners: [face('wit')] })])).toEqual([]);
    expect(
      advise([read('speed', { failRate: 3, partners: [face('wit'), face('guts', 'green')] })]),
    ).toEqual([
      {
        kind: 'training',
        stat: 'speed',
        failRate: 3,
        reasons: [{ kind: 'bond', count: 2, more: false }],
      },
    ]);
  });
  it('클래식 6월까지만, 시기를 모르면 말하지 않는다', () => {
    const menus = [read('speed', { partners: [face('wit'), face('power')] })];
    expect(advise(menus, at(36))).toHaveLength(1);
    expect(advise(menus, at(37))).toEqual([]);
    expect(advise(menus, at(0))).toEqual([]);
    expect(advise(menus, { turn: null })).toEqual([]);
  });
  it('유형 표시가 없는 얼굴은 세지 않고, 빈 게이지는 센다', () => {
    const none = face('none');
    expect(advise([read('speed', { partners: [none, none, face('wit')] })])).toEqual([]);
    const empty = face('wit', null, { bond: 0 });
    expect(advise([read('speed', { partners: [empty, empty] })])).toHaveLength(1);
  });
  it('유형을 못 읽은 얼굴은 세지 않고 더 많을 수 있다고만 한다', () => {
    expect(advise([read('speed', { partners: [face('wit'), face(null)] })])).toEqual([]);
    expect(
      advise([read('speed', { partners: [face('wit'), face('guts'), face(null)] })])[0],
    ).toMatchObject({ reasons: [{ kind: 'bond', count: 2, more: true }] });
  });
  it('친구 카드는 파랑일 때만 쌓을 서포트이고, 우정 훈련은 없다', () => {
    const w = (band: TrainingPartner['band']) =>
      advise([read('speed', { partners: [face('wit'), face('friend', band)] })]);
    expect(w('blue')).toHaveLength(1);
    expect(w('green')).toEqual([]);
    expect(w('max')).toEqual([]);
  });
  it('색을 모르면 길이가 어떻든 우정 훈련도 쌓기도 아니다. 센 수보다 많을 수 있다고만 한다', () => {
    const unknown = [95, 30, null].map((bond) => face('speed', null, { bond }));
    expect(advise([read('speed', { partners: unknown })])).toEqual([]);
    expect(
      advise([read('speed', { partners: [face('wit'), face('power'), ...unknown] })])[0],
    ).toMatchObject({ reasons: [{ kind: 'bond', count: 2, more: true }] });
  });
  it('주황 이상이 자기 유형의 훈련에 있을 때만 우정 훈련이고, 6월 뒤에도 말한다', () => {
    expect(advise([read('speed', { partners: [face('wit', 'max')] })], at(50))).toEqual([]);
    expect(
      advise([read('speed', { partners: [face('speed', 'orange')] })], at(50))[0],
    ).toMatchObject({ stat: 'speed', reasons: [{ kind: 'friendship', count: 1 }] });
  });
});

describe('순서와 묶기', () => {
  const friendly = read('power', { failRate: 9, partners: [face('power', 'orange')] });
  const build = read('speed', { partners: [face('wit'), face('guts'), face('friend')] });
  it('우정 훈련이 쌓기보다 먼저지만, 실패율이 10%를 넘으면 대안도 아니다(D386)', () => {
    // 주니어의 무인도에서는 우정 쌓기가 먼저다(`bond-first.test.ts`)
    const classic = at(30);
    const safe = { ...friendly, failRate: 0 };
    expect(advise([build, safe], classic)).toMatchObject([{ stat: 'power' }, { stat: 'speed' }]);
    const risky = { ...friendly, failRate: 11 };
    expect(advise([build, risky], classic)).toMatchObject([{ stat: 'speed' }]);
  });
  it('한 훈련에 이유가 겹치면 한 줄이다', () => {
    const both = read('power', {
      partners: [face('power', 'orange'), face('wit'), face('guts')],
      hintButtons: buttons('power'),
    });
    both.partners = [{ ...both.partners![0]!, hint: true }, ...both.partners!.slice(1)];
    expect(advise([both])).toEqual([
      {
        kind: 'training',
        stat: 'power',
        failRate: 0,
        reasons: [
          { kind: 'friendship', count: 1 },
          { kind: 'bond', count: 2, more: false },
          { kind: 'hint', supportId: 'pw', names: ['스킬 c'] },
        ],
      },
    ]);
  });
  it('서포트가 많은 쪽, 같으면 실패율이 낮은 쪽', () => {
    const two = [face('wit'), face('guts')];
    const guts = read('guts', { failRate: 5, partners: two });
    expect(advise([guts, build])[0]).toMatchObject({ stat: 'speed' });
    for (const failRate of [20, null])
      expect(
        advise([read('wit', { failRate, partners: two }), { ...guts, failRate: 0 }])[0],
      ).toMatchObject({ stat: 'guts' });
  });
  it('체력이 낮으면 실패율이 0%인 훈련이 없을 때만 휴식이 먼저다. 모자란 스탯은 알림이다', () => {
    const x: Partial<AdviceInput> = {
      trainee: 't',
      runnerCardId: 't',
      targetStats: { speed: 1000, stamina: null, power: null, guts: null, wit: null },
    };
    expect(advise([build], x).map((a) => a.kind)).toEqual(['training', 'stat-gap']);
    expect(
      advise([build], { ...x, turn: { ...input([]).turn!, energy: 30 } }).map((a) => a.kind),
    ).toEqual(['training', 'rest', 'stat-gap']);
    const risky = { ...build, failRate: 12 };
    expect(
      advise([risky], { ...x, turn: { ...input([]).turn!, energy: 30 } }).map((a) => a.kind),
    ).toEqual(['rest', 'stat-gap']);
  });
});

describe('힌트', () => {
  const hinting = (type: TrainingPartner['type'], stat: StatName = 'wit') =>
    read(stat, { partners: [face(type, 'blue', { hint: true })], hintButtons: buttons(stat) });
  const hintOf = (menus: TrainingMenuRead[], x?: Partial<AdviceInput>) => {
    const [a] = advise(menus, x);
    return a && 'reasons' in a ? a.reasons.find((r) => r.kind === 'hint') : a;
  };

  it('유형과 덱으로 하나로 좁혀지면 그 카드와 남은 핵심 힌트를 말한다', () => {
    expect(hintOf([hinting('power')])).toEqual({
      kind: 'hint',
      supportId: 'pw',
      names: ['스킬 c'],
    });
  });
  it('같은 유형이 둘이거나 덱을 다 모르거나 유형을 못 읽으면 카드를 말하지 않는다', () => {
    expect(hintOf([hinting('speed')])).toEqual({
      kind: 'hint',
      supportId: null,
      names: ['스킬 a', '스킬 b'],
    });
    const deck = (supports: (string | null)[]) => ({
      state: { ...input([]).state, deck: { supports } } as unknown as TrainingState,
    });
    for (const supports of [
      ['pw', 'sp1', 'sp2', 'gu', 'wi', null],
      ['pw', 'sp1', 'sp2', 'gu', 'wi', '모름'],
    ])
      expect(hintOf([hinting('power')], deck(supports))).toMatchObject({ supportId: null });
    expect(hintOf([hinting(null)])).toMatchObject({ supportId: null });
  });
  it('그 카드에 핵심이 안 남았거나, 이벤트로만 얻거나, 목표가 없으면 권하지 않는다', () => {
    expect(hintOf([hinting('guts')])).toBeUndefined();
    expect(hintOf([hinting('none')])).toBeUndefined();
    expect(hintOf([hinting('power')], { missing: [miss('a')] })).toBeUndefined();
    expect(hintOf([hinting('power')], { missing: [miss('c', { training: false })] })).toBe(
      undefined,
    );
    expect(hintOf([hinting('power')], { gradeOf: () => null })).toBeUndefined();
  });
  it('얼굴의 `!`만 가려졌으면 그 카드일 수 있다고만 본다', () => {
    const veiled = (type: TrainingPartner['type']) =>
      read('wit', { partners: [face(type, 'blue', { hint: null })], hintButtons: buttons('wit') });
    expect(hintOf([veiled('power')])).toEqual({ kind: 'hint', supportId: null, names: ['스킬 c'] });
    expect(hintOf([veiled('guts')])).toBeUndefined();
    const button = { ...veiled('power'), hintButtons: buttons() };
    expect(hintOf([button])).toBeUndefined();
  });
  it('하나는 `!`가 보이고 하나는 가려졌으면: 보이는 카드에 핵심이 남았을 때만 그 이름을 말한다', () => {
    const two = (shown: TrainingPartner['type'], veiled: TrainingPartner['type']) =>
      read('wit', {
        partners: [face(shown, 'blue', { hint: true }), face(veiled, 'blue', { hint: null })],
        hintButtons: buttons('wit'),
      });
    expect(hintOf([two('power', 'speed')])).toMatchObject({ supportId: 'pw', names: ['스킬 c'] });
    // 근성 카드에는 핵심이 안 남았고, 가려진 파워 카드에는 남았다
    expect(hintOf([two('guts', 'power')])).toMatchObject({ supportId: null, names: ['스킬 c'] });
    expect(hintOf([two('guts', 'wit')])).toBeUndefined();
  });
  it('안 눌러 본 훈련은 단추로 알고, 여럿이면 모두 말한다', () => {
    const menus = [read('speed', { partners: [], hintButtons: buttons('stamina', 'guts') })];
    expect(advise(menus)).toEqual([
      {
        kind: 'press',
        why: 'hint',
        stats: ['stamina', 'guts'],
        names: ['스킬 a', '스킬 b', '스킬 c'],
      },
    ]);
    expect(advise(menus, { gradeOf: () => null })).toEqual([]);
  });
});

describe('비교 표의 표시와 시나리오', () => {
  const menus = [
    read('speed', {
      partners: [face('wit'), face('speed', 'max')],
      hintButtons: [false, true, null, false, false],
      island: { gain: 60, left: 20, evalTurns: 3 },
    }),
    read('wit', {
      partners: [],
      hintButtons: [false, true, true, false, false],
      island: { gain: 75, left: 5, evalTurns: 3 },
    }),
  ];
  const mark = (list: TrainingMenuRead[], x: Partial<AdviceInput> = {}, ...off: AdviceGroup[]) =>
    markComparison(compareTrainings(list, null)!, input(list, x), new Set(off));
  it('안 눌러 본 훈련에는 `!`만 붙는다. 목표가 없어도 보인다', () => {
    const c = mark(menus, { gradeOf: () => null });
    const only = { friendship: false, bond: 0, bondMore: false, bondUnknown: false, hint: true };
    expect(c.rows.map((r) => r.marks)).toEqual([
      { friendship: true, bond: 1, bondMore: false, bondUnknown: false, hint: false },
      only,
      only,
      undefined,
      undefined,
    ]);
  });
  it('얼굴이 가려졌거나 못 읽은 훈련은 0명이 아니라 모름이다', () => {
    const [speed] = menus;
    const unknownAt = (x: Partial<TrainingMenuRead>, turn = 20) =>
      mark([speed!, read('wit', x)], at(turn)).rows[4]!.marks?.bondUnknown ?? false;
    expect(unknownAt({})).toBe(true);
    expect(unknownAt({ partners: [] })).toBe(false);
    expect(unknownAt({ partners: [face('none', null)] })).toBe(false);
    const other = { partners: [face('power', null, { bond: 70 })] };
    expect(unknownAt(other)).toBe(true);
    // 쌓는 시기가 지나면 우정 훈련일 수 있는 얼굴만
    expect(unknownAt(other, 50)).toBe(false);
    expect(unknownAt({ partners: [face('wit', null, { bond: 90 })] }, 50)).toBe(true);
  });
  it('무인도는 읽은 값만. 남는 Pt는 훈련마다 다르다', () => {
    expect(scenarioPlan(menus)).toEqual({
      kind: 'island',
      gains: [
        { stat: 'speed', gain: 60, left: 20, goal: null },
        { stat: 'wit', gain: 75, left: 5, goal: null },
      ],
      done: false,
      evalTurns: 3,
    });
    const blank = { gain: null, left: null, evalTurns: null };
    expect(scenarioPlan(menus.map((r) => ({ ...r, island: blank })))).toBeNull();
    expect(scenarioPlan([read('speed')])).toBeNull();
  });
  it('종류를 끄면 그 표시만 사라진다', () => {
    expect(mark(menus, {}, 'bond').rows[0]!.marks).toBeUndefined();
    expect(mark(menus, {}, 'hints').rows[1]!.marks).toBeUndefined();
    expect(advise(menus, {}, 'bond', 'hints')).toEqual([]);
    expect(advise(menus, {}, ...ADVICE_GROUPS)).toEqual([]);
  });
});

it('새 칸이 하나도 없으면 전과 똑같다', () => {
  const menus = [read('speed'), read('wit', { failRate: 9 })];
  expect(trainingAdvice(input(menus))).toEqual(trainingAdvice(input([])));
  const c = compareTrainings(menus, null)!;
  expect(markComparison(c, input(menus), new Set())).toStrictEqual(c);
});

describe('무지개 테두리(APK 130)', () => {
  const lit = (
    type: TrainingPartner['type'],
    band: TrainingPartner['band'],
    friendship: boolean | null,
  ) => ({ ...face(type, band), friendship }) as TrainingPartner;
  const reasonsOf = (menus: TrainingMenuRead[], x?: Partial<AdviceInput>) =>
    advise(menus, x).flatMap((a) => ('reasons' in a ? a.reasons : []));

  it('색이 아니라 테두리로 안다: 파란 그룹 카드도, 유형이 달라도 우정 훈련이다', () => {
    expect(reasonsOf([read('stamina', { partners: [lit('group', 'blue', true)] })])).toEqual([
      { kind: 'friendship', count: 1 },
    ]);
    // 주황이고 유형이 같아도 테두리가 없으면 아니다
    expect(reasonsOf([read('speed', { partners: [lit('speed', 'orange', false)] })])).toEqual([]);
  });
  it('켜진 서포트는 쌓을 서포트로 세지 않는다', () => {
    const partners = [lit('group', 'blue', true), lit('speed', 'blue', false)];
    expect(reasonsOf([read('wit', { partners })])).toEqual([{ kind: 'friendship', count: 1 }]);
  });
  it('단추를 알면 단추가 먼저이고, 얼굴이 가려졌으면 몇 명인지는 말하지 않는다', () => {
    expect(reasonsOf([read('speed', { friendshipButtons: buttons('speed') })])).toEqual([
      { kind: 'friendship', count: null },
    ]);
    const old = { partners: [face('speed', 'max')] };
    expect(reasonsOf([read('speed', { ...old, friendshipButtons: buttons() })])).toEqual([]);
  });
  it('테두리가 가려져 모르면(null) 색으로 넘어가지 않고 모름으로 둔다', () => {
    const veiled = [null, null, null, null, null];
    const known = read('wit', { partners: [], friendshipButtons: veiled });
    for (const x of [
      { partners: [lit('speed', 'max', null)] },
      { partners: [face('speed', 'max')], friendshipButtons: veiled },
      { partners: [lit('speed', 'max', null)], friendshipButtons: veiled },
    ]) {
      const menus = [read('speed', x), known];
      expect(reasonsOf(menus)).toEqual([]);
      const c = markComparison(compareTrainings(menus, null)!, input(menus), new Set());
      expect(c.rows[0]!.marks).toMatchObject({ friendship: null });
    }
  });
  it('표: 안 눌러 본 훈련의 단추가 가려졌거나 쌓을 서포트가 있어도 모름을 숨기지 않는다', () => {
    const menus = [
      read('speed', {
        partners: [lit('wit', 'blue', false), lit('speed', 'orange', null)],
        friendshipButtons: [null, false, null, false, false],
      }),
      read('wit', { partners: [] }),
    ];
    const c = markComparison(compareTrainings(menus, null)!, input(menus), new Set());
    expect(c.rows.map((r) => r.marks?.friendship)).toEqual([
      null,
      undefined,
      null,
      undefined,
      undefined,
    ]);
    expect(c.rows[0]!.marks).toMatchObject({ bond: 1 });
  });
  it('한 턴에 한 번이라도 테두리를 보았으면 나중에 없음으로 읽혀도 우정 훈련이다(D201)', () => {
    const lit1 = read('speed', { partners: [], friendshipButtons: buttons('stamina', 'power') });
    const faded = read('stamina', {
      partners: [lit('stamina', 'orange', false)],
      friendshipButtons: buttons(),
    });
    for (const menus of [
      [lit1, faded],
      [faded, lit1],
    ]) {
      expect(advise(menus)).toMatchObject([
        { kind: 'training', stat: 'stamina', reasons: [{ kind: 'friendship', count: null }] },
        { kind: 'press', why: 'friendship', stats: ['power'] },
      ]);
      const c = markComparison(compareTrainings(menus, null)!, input(menus), new Set());
      expect(c.rows.map((r) => r.marks?.friendship ?? false)).toEqual(buttons('stamina', 'power'));
    }
    // 얼굴의 테두리만 보았어도 같다
    const byFace = read('speed', {
      partners: [lit('speed', 'orange', true)],
      friendshipButtons: buttons(),
    });
    expect(reasonsOf([byFace])).toEqual([{ kind: 'friendship', count: 1 }]);
  });
  it('안 눌러 본 우정 훈련은 모두 말하고, 눌러 본 우정 훈련 다음이다', () => {
    const menus = [
      read('speed', {
        partners: [lit('speed', 'max', true)],
        friendshipButtons: buttons('speed', 'power', 'wit'),
      }),
    ];
    expect(advise(menus)).toMatchObject([
      { kind: 'training', stat: 'speed' },
      { kind: 'press', why: 'friendship', stats: ['power', 'wit'] },
    ]);
    expect(advise(menus, {}, 'bond')).toEqual([]);
  });
  it('눌러 본 훈련이 우정이 아니면 안 눌러 본 우정 훈련을 먼저 눌러 보라고 한다', () => {
    const menus = [
      read('speed', {
        partners: [lit('wit', 'blue', false), lit('guts', 'blue', false)],
        friendshipButtons: buttons('power'),
        hintButtons: buttons('guts'),
      }),
    ];
    expect(advise(menus)).toMatchObject([
      { kind: 'press', why: 'friendship', stats: ['power'] },
      { kind: 'training', stat: 'speed' },
    ]);
    // 힌트만 뜬 훈련은 쌓기보다 뒤라 대안이다
    const hintOnly = [{ ...menus[0]!, friendshipButtons: buttons() }];
    expect(advise(hintOnly)).toMatchObject([
      { kind: 'training', stat: 'speed' },
      { kind: 'press', why: 'hint', stats: ['guts'] },
    ]);
  });
  it('표에도 안 눌러 본 우정 훈련이 붙는다', () => {
    const menus = [
      read('speed', { partners: [], friendshipButtons: buttons('power') }),
      read('wit', { partners: [] }),
    ];
    const c = markComparison(compareTrainings(menus, null)!, input(menus), new Set());
    expect(c.rows.map((r) => r.marks?.friendship ?? false)).toEqual(buttons('power'));
  });
});

describe('무인도 평가회', () => {
  type Goal = 'ticket' | 'plan' | null;
  const at = (
    stat: StatName,
    gain: number | null,
    left: number | null,
    evalTurns: number,
    goal: Goal = 'plan',
  ) => read(stat, { island: { gain, left, evalTurns, goal, done: false } });
  const done = read('speed', { island: { gain: 84, left: null, evalTurns: 1, done: true } });
  const plan = (...menus: TrainingMenuRead[]) => scenarioDeadline(input(menus)) ?? undefined;

  it('눌러 본 훈련의 양으로 채우는 데 걸리는 턴이 남은 턴보다 적지 않을 때만 알린다', () => {
    // 남은 양 210, 가장 많이 오르는 84로 세 턴
    const menus = (turns: number) => [at('speed', 84, 126, turns), at('wit', 60, 150, turns)];
    expect(plan(...menus(4))).toBeUndefined();
    expect(plan(...menus(3))).toEqual({
      kind: 'island-plan',
      evalTurns: 3,
      fills: [],
      pace: 'exact',
    });
    expect(plan(...menus(2))).toMatchObject({ pace: 'short' });
  });
  it('이번에 채우는 훈련을 함께 알리고, 이미 채웠거나 모르면 말하지 않는다', () => {
    const fills = { kind: 'island-plan', evalTurns: 1, fills: ['speed'], pace: 'exact' };
    expect(plan(at('speed', 84, 0, 1), at('wit', 60, 20, 1))).toEqual(fills);
    // 오르는 양을 못 읽었어도 이번에 채우는 것은 안다
    expect(plan(at('speed', null, 0, 1), at('wit', 60, 20, 1))).toEqual(fills);
    expect(plan(done)).toBeUndefined();
    expect(scenarioPlan([done])).toMatchObject({ done: true });
    expect(plan(at('speed', 84, null, 1))).toBeUndefined();
    expect(plan(at('speed', 0, 50, 1))).toBeUndefined();
    expect(plan(at('speed', 84, 0, 1, null))).toBeUndefined();
  });
  it('실기기(D214): 177 남음, 가장 많이 +101, 두 턴이면 모두 훈련해야 채우는 것이다', () => {
    const menus = (turns: number) => [at('speed', 101, 76, turns), at('wit', 60, 117, turns)];
    expect(plan(...menus(3))).toBeUndefined();
    expect(plan(...menus(2))).toMatchObject({ pace: 'exact', fills: [] });
    expect(plan(...menus(1))).toMatchObject({ pace: 'short' });
  });
  it('특훈권에 닿는 것은 계획을 채우는 것이 아니다. 특훈권까지도 빠듯할 때만 알린다', () => {
    expect(plan(at('speed', 84, 0, 2, 'ticket'))).toBeUndefined();
    expect(plan(at('speed', 84, 0, 1, 'ticket'))).toMatchObject({ fills: [] });
    expect(plan(at('speed', 84, 100, 4, 'ticket'))).toBeUndefined();
    expect(plan(at('speed', 84, 100, 3, 'ticket'))).toMatchObject({ pace: 'ticket', fills: [] });
    expect(plan(at('speed', 84, 100, 2, 'ticket'))).toMatchObject({ pace: 'short' });
  });
  it('훈련마다 goal이 다르면 완성까지로만 센다', () => {
    // 스피드는 파란 선을 넘어 완성까지 160, 지능은 특훈권까지 5
    const menus = (turns: number) => [
      at('speed', 80, 80, turns),
      at('wit', 60, 5, turns, 'ticket'),
    ];
    expect(plan(...menus(3))).toBeUndefined();
    expect(plan(...menus(2))).toMatchObject({ evalTurns: 2, fills: [] });
  });
  it('우정 훈련보다 먼저이고, 시나리오를 끄면 없다', () => {
    const menus = [{ ...at('speed', 84, 0, 1), friendshipButtons: buttons('speed') }];
    expect(trainingAdvice(input(menus)).pick).toMatchObject({ facts: { plan: 1 } });
    // 이번에 채우는 훈련을 추천했으면 알림으로 되풀이하지 않는다
    expect(advise(menus).map((a) => a.kind)).toEqual(['training']);
    expect(trainingAdvice(input(menus), new Set(['scenario'] as const)).pick).toMatchObject({
      facts: { plan: null },
    });
  });
});
