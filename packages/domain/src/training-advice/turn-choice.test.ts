/** 이번 턴의 추천과 대안(TRN-13 4단계): 고르는 순서와 대안의 규칙 */
import { describe, expect, it } from 'vitest';
import type { Race } from '@uma/schema/data';
import { replay, type StatName } from '../training/index.ts';
import {
  trainingAdvice,
  type AdviceGroup,
  type AdviceInput,
  type AdviceTurn,
  type TrainingMenuRead,
} from './index.ts';

const race = (id: string, turn: number, x: Partial<Race> = {}): Race =>
  ({
    id,
    nameKo: `레이스${id}`,
    grade: 'G3',
    terrain: 'turf',
    distance: 1600,
    schedule: [
      {
        year: Math.ceil(turn / 24),
        month: Math.floor(((turn - 1) % 24) / 2) + 1,
        half: ((turn - 1) % 2) + 1,
      },
    ],
    ...x,
  }) as unknown as Race;
const MILER = { turf: 7, dirt: 1, short: 5, mile: 7, middle: 6, long: 1 };
const short = { text: '팬을 5000명 모은다', status: 'short' as const, fansLeft: 3752 };

const input = (
  t: Partial<AdviceTurn>,
  menus: TrainingMenuRead[] = [],
  x: Partial<AdviceInput> = {},
): AdviceInput => ({
  state: replay([]),
  turn: {
    turn: 20,
    turnsLeft: 5,
    stats: [300, 300, 300, 300, 300],
    skillPt: 0,
    mood: 'good',
    energy: 90,
    ...t,
  },
  scenarioId: 'ura',
  trainee: 't',
  runnerCardId: 't',
  targetStats: { speed: 1200, stamina: 1200, power: 1200, guts: null, wit: null },
  gradeOf: () => null,
  skills: null,
  tiers: null,
  events: null,
  menus,
  races: [],
  aptitudes: MILER,
  ...x,
});
const face = (type: StatName, friendship = false) => ({
  type,
  bond: friendship ? 90 : 30,
  band: friendship ? ('orange' as const) : ('blue' as const),
  hint: false,
  friendship,
});
const press = (selected: StatName, x: Partial<TrainingMenuRead> = {}): TrainingMenuRead => ({
  selected,
  gains: [0, 0, 0, 0, 0].map((_, k) =>
    k === ['speed', 'stamina', 'power', 'guts', 'wit'].indexOf(selected) ? 10 : 0,
  ),
  skillPt: 5,
  failRate: 0,
  partners: [],
  friendshipButtons: [false, false, false, false, false],
  ...x,
});
const FRIEND = { partners: [face('speed', true)] };
/** 추천과 대안을 짧은 글자로 */
const plan = (i: AdviceInput, ...off: AdviceGroup[]) => {
  const { pick, alt } = trainingAdvice(i, new Set(off));
  return [pick, alt].map((c) =>
    !c
      ? null
      : c.kind === 'training'
        ? c.facts.stat
        : c.kind === 'press'
          ? `press:${c.stats.join(',')}`
          : c.kind === 'rest'
            ? `rest:${c.why}`
            : c.kind === 'race' && c.why !== 'entry' && c.last
              ? 'race!'
              : c.kind,
  );
};

describe('쓸 수 없는 턴과 행동', () => {
  it('레이스 날과 시기를 모르는 턴에는 휴식·외출·레이스가 없다. 파이널즈에는 레이스만 없다(D495)', () => {
    const at = (t: Partial<AdviceTurn>) =>
      plan(input({ energy: 20, mood: 'bad', goal: short, ...t }, [], { races: [race('1', 20)] }));
    for (const t of [{ turnsLeft: 0 }, { turn: 73, turnsLeft: 0 }, { turn: 0 }])
      expect(at(t)).toEqual([null, null]);
    expect(at({ turn: 73 })).toEqual(['rest:energy', 'outing']);
    expect(at({ turn: 73, energy: 90, mood: 'good' })).toEqual([null, null]);
  });
  it('데뷔전으로 짐작한 턴이라도 훈련을 눌러 봤으면 체력과 의욕을 본다(D420)', () => {
    const at = (t: Partial<AdviceTurn>, menus: TrainingMenuRead[]) =>
      plan(input({ turn: 12, turnsLeft: null, ...t }, menus))[0];
    const seen = [press('speed', { failRate: 35 })];
    expect(at({ energy: 20 }, seen)).toBe('rest:energy');
    expect(at({ mood: 'bad' }, seen)).toBe('outing');
    // 눌러 보지 않았으면 데뷔전이고, '실전'을 읽었으면 눌러 본 것은 앞 턴의 것이다
    expect(at({ energy: 20 }, [])).toBeNull();
    expect(at({ energy: 20, turnsLeft: 0 }, seen)).toBeNull();
    expect(at({ energy: 20, turn: 20, turnsLeft: 0 }, seen)).toBeNull();
  });
  it('데뷔 전에는 레이스를, 개선문에서는 휴식·외출을 말하지 않는다', () => {
    const races = [race('1', 11), race('2', 12), race('3', 13)];
    for (const [turn, want] of [
      [11, null],
      [12, null],
      [13, 'race!'],
    ] as const)
      expect(plan(input({ turn, goal: short }, [], { races }))[0]).toBe(want);
    expect(plan(input({ energy: 20, mood: 'bad' }, [], { scenarioId: 'larc' }))).toEqual([
      null,
      null,
    ]);
  });
});

describe('레이스', () => {
  const at = (races: Race[], t: Partial<AdviceTurn> = {}, menus: TrainingMenuRead[] = []) =>
    plan(input({ goal: short, ...t }, menus, { races }));
  it('팬 수가 모자랄 때만, 적성에 맞을 때만 말한다', () => {
    expect(at([race('1', 20)])).toEqual(['race!', null]);
    for (const status of ['done', 'entry', 'none', null] as const)
      expect(at([race('1', 20)], { goal: { ...short, status } })).toEqual([null, null]);
    expect(at([race('1', 20)], { goal: undefined })).toEqual([null, null]);
    expect(at([race('1', 20, { terrain: 'dirt' })])).toEqual([null, null]);
    // 거리 B부터 맞는다(B16). C는 아니다
    expect(at([race('1', 20, { distance: 2000 })])).toEqual(['race!', null]);
    expect(at([race('1', 20, { distance: 1200 })])).toEqual([null, null]);
    expect(at([race('1', 21)])).toEqual([null, null]);
  });
  it('목표까지 맞는 레이스가 이번뿐이면 훈련보다 먼저, 아니면 대안이다', () => {
    const friend = [press('speed', FRIEND)];
    expect(at([race('1', 20)], {}, friend)).toEqual(['race!', 'speed']);
    expect(at([race('1', 20), race('2', 24)], {}, friend)).toEqual(['speed', 'race']);
    // 목표 턴부터는 늦다. 남은 턴을 모르면 이번뿐이라고 하지 않는다
    expect(at([race('1', 20), race('2', 25)], {}, friend)).toEqual(['race!', 'speed']);
    expect(at([race('1', 20)], { turnsLeft: null }, friend)).toEqual(['speed', 'race']);
  });
  it('등급이 높은 것부터 적고, 끄면 없다', () => {
    const races = [race('1', 20), race('2', 20, { grade: 'G1' })];
    expect(trainingAdvice(input({ goal: short }, [], { races })).pick).toMatchObject({
      kind: 'race',
      fansLeft: 3752,
      terrain: 'turf',
      distance: 'mile',
      names: ['레이스2', '레이스1'],
    });
    expect(plan(input({ goal: short }, [], { races }), 'race')).toEqual([null, null]);
  });
});

describe('체력과 의욕', () => {
  it('체력 50 이하: 실패율 0%인 훈련이 없으면 휴식, 있으면 훈련이고 휴식은 대안이다', () => {
    expect(plan(input({ energy: 42 }))).toEqual(['rest:energy', null]);
    const risky = press('speed', { ...FRIEND, failRate: 16 });
    expect(plan(input({ energy: 42 }, [risky]))).toEqual(['rest:energy', null]);
    expect(trainingAdvice(input({ energy: 42 }, [risky])).pick).toMatchObject({ minFail: 16 });
    expect(plan(input({ energy: 42 }, [press('speed', FRIEND)]))).toEqual(['speed', 'rest:energy']);
  });
  it('체력 50 이하: 실패율 1~15%면 우정 훈련·건설 계획만 휴식보다 먼저다. 쌓기나 채우는 양뿐이면 휴식이다', () => {
    const tired = (...menus: TrainingMenuRead[]) => plan(input({ energy: 42 }, menus));
    const friend = (failRate: number) => press('speed', { ...FRIEND, failRate });
    expect(tired(friend(15))).toEqual(['speed', 'rest:energy']);
    expect(tired(friend(16))).toEqual(['rest:energy', null]);
    const build = press('power', { partners: [face('wit'), face('guts')], failRate: 4 });
    expect(tired(build)).toEqual(['rest:energy', 'power']);
    expect(tired(press('speed', { failRate: 3 }), press('power', { failRate: 4 }))[0]).toBe(
      'rest:energy',
    );
    // 0%인 훈련이 있어 훈련이 먼저일 때, 쌓기뿐인 4%가 그 앞에 서지 않는다
    expect(tired(build, press('speed'))).toEqual(['speed', 'rest:energy']);
  });
  it('합숙 전 휴식 → 의욕 → 훈련. 체력과 의욕이 모두 낮으면 외출이 대안이다', () => {
    const friend = [press('speed', FRIEND)];
    expect(plan(input({ turn: 36, energy: 65 }, friend))).toEqual(['rest:camp', 'speed']);
    expect(plan(input({ mood: 'bad' }, friend))).toEqual(['outing', 'speed']);
    expect(plan(input({ mood: 'bad', energy: 40 }))).toEqual(['rest:energy', 'outing']);
    expect(plan(input({ turn: 38, mood: 'worst' }))).toEqual(['rest:mood', null]);
    expect(plan(input({ mood: 'bad', energy: 40 }, friend), 'condition')).toEqual(['speed', null]);
  });
});

describe('훈련끼리', () => {
  it('모든 점에서 앞서면 대안이 없고 그렇다고 적는다', () => {
    const i = input({}, [press('speed', { ...FRIEND, skillPt: 9 }), press('power')]);
    expect(plan(i)).toEqual(['speed', null]);
    expect(trainingAdvice(i).pick).toMatchObject({ best: true, fillsMost: null, seen: 2 });
  });
  it('추천보다 나은 점이 있으면 대안으로, 나은 점과 못한 점을 함께', () => {
    const power = press('power', { gains: [0, 0, 16, 0, 0], failRate: 9 });
    const i = input({}, [press('speed', FRIEND), power]);
    expect(plan(i)).toEqual(['speed', 'power']);
    expect(trainingAdvice(i).pick).toMatchObject({ best: false });
    expect(trainingAdvice(i).alt).toMatchObject({
      versus: { better: 'fill', by: 6, worse: 'fail' },
    });
  });
  it('실패율이 15%를 넘는 훈련은 대안도 아니다(D386). 15%까지는 0%와 같은 줄이고, 다른 점이 같으면 낮은 쪽이다. 채우는 양은 모자란 스탯만 센다', () => {
    const near = press('speed', { ...FRIEND, failRate: 15 });
    expect(plan(input({}, [near, press('power')]))).toEqual(['speed', 'power']);
    expect(plan(input({}, [press('speed', { failRate: 3 }), press('power')]))[0]).toBe('power');
    const friend = press('speed', { ...FRIEND, failRate: 16 });
    const safe = input({}, [friend, press('power')]);
    expect(plan(safe)).toEqual(['power', null]);
    expect(trainingAdvice(safe).pick).toMatchObject({ onlySafe: true });
    // 근성은 목표가 없어 채우는 양이 0이다
    expect(plan(input({}, [press('guts'), press('power')]))).toEqual(['power', null]);
  });
  it('하나만 눌러 봤고 우정·힌트가 없으면 견줄 수 없어 추천하지 않는다', () => {
    const i = input({}, [press('speed')]);
    expect(plan(i)).toEqual([null, null]);
    expect(trainingAdvice(i).notes.map((a) => a.kind)).toEqual(['stat-gap']);
  });
  it('0%인 훈련이 추천할 이유가 없으면, 체력이 낮을 때 휴식이 먼저다', () => {
    const risky = press('speed', { ...FRIEND, failRate: 35 });
    const i = input({ energy: 20 }, [press('wit'), risky], { targetStats: null });
    expect(plan(i)).toEqual(['rest:energy', null]);
  });
  it('가장 많이 채우는 스탯의 이름은 그 스탯도 앞설 때만 말한다', () => {
    const a = press('speed', { gains: [10, 0, 8, 0, 0] });
    const b = press('stamina', { gains: [14, 0, 0, 0, 0] });
    const most = (...m: TrainingMenuRead[]) => {
      const { pick } = trainingAdvice(input({}, m));
      return pick?.kind === 'training' ? pick.fillsMost : null;
    };
    expect(most(a, b)).toBe('all');
    expect(most(a, { ...b, gains: [9, 0, 0, 0, 0] })).toBe('speed');
  });
  it('얼굴·실패율을 덜 읽은 훈련이 있으면 앞선다거나 혼자 0%라고 하지 않는다', () => {
    const lit = [true, false, true, false, false];
    const speed = press('speed', { ...FRIEND, friendshipButtons: lit });
    const veiled = press('power', { partners: undefined, friendshipButtons: lit });
    expect(trainingAdvice(input({}, [speed, veiled])).pick).toMatchObject({ best: false });
    const unread = press('power', { failRate: null });
    expect(trainingAdvice(input({}, [press('speed', FRIEND), unread])).pick).toMatchObject({
      best: false,
      onlySafe: false,
    });
  });
  describe('덜 읽은 인원으로는 몇 명 차이인지 말하지 않는다(D419)', () => {
    /** 누구인지, 우정이 켜졌는지 못 읽은 얼굴 */
    const hidden = { type: null, bond: null, band: null, hint: null, friendship: null };
    const by = (i: AdviceInput) => {
      const { alt } = trainingAdvice(i);
      return alt?.kind === 'training' && alt.versus
        ? `${alt.facts.stat}:${alt.versus.better}:${alt.versus.by}`
        : null;
    };
    it('쌓을 서포트', () => {
      const two = [face('power'), face('power')];
      const at = (pick: object[], alt: object[]) =>
        by(
          input({}, [
            press('speed', { partners: [face('speed', true), ...pick] as never }),
            press('power', { partners: alt as never }),
          ]),
        );
      expect(at([], two)).toBe('power:bond:2');
      expect(at([hidden], two)).toBe('power:bond:null');
      expect(at([], [...two, hidden])).toBe('power:bond:null');
    });
    it('우정 서포트. 우정 훈련이 아닌 것을 알면 0명으로 센다', () => {
      // 스탯이 훨씬 더 올라 우정 1명인 스피드보다 먼저 둔 파워(시나리오 규칙)
      const at = (pick: Partial<TrainingMenuRead>, alt: object[] = []) =>
        by(
          input(
            {},
            [
              press('speed', {
                gains: [42, 0, 0, 0, 0],
                partners: [face('speed', true), ...alt] as never,
                friendshipButtons: [true, false, null, false, false],
              }),
              press('power', {
                gains: [0, 0, 80, 0, 0],
                skillPt: 40,
                friendshipButtons: [true, false, null, false, false],
                ...pick,
              }),
            ],
            { scenarioId: 'mujinto', targetStats: null },
          ),
        );
      expect(at({})).toBe('speed:friendship:1');
      expect(at({ partners: [hidden] as never })).toBe('speed:friendship:null');
      expect(at({ partners: undefined })).toBe('speed:friendship:null');
    });
  });
  it('추천에 힌트가 없으면 안 눌러 본 핵심 힌트가 대안이다', () => {
    const build = press('speed', {
      partners: [face('wit'), face('guts')],
      hintButtons: [false, false, false, false, true],
    });
    const x: Partial<AdviceInput> = {
      state: {
        ...replay([]),
        deck: { ...replay([]).deck, supports: ['c', null, null, null, null, null] },
      },
      support: () => ({ type: 'wit', hintSkills: ['h'] }),
      missing: [
        {
          skillId: 'h',
          cards: [],
          training: true,
          event: false,
          gone: false,
          planned: false,
          grade: 'core',
        },
      ],
      gradeOf: () => 'core',
      skills: { byId: () => ({ id: 'h', name: '충동' }) } as never,
    };
    expect(plan(input({}, [build], x))).toEqual(['speed', 'press:wit']);
  });
  it('모자란 스탯은 비교 표의 목표 칸이 보일 때만 대신한다', () => {
    const menus = [press('speed', FRIEND), press('power')];
    const notes = (...off: AdviceGroup[]) =>
      trainingAdvice(input({}, menus), new Set(off)).notes.map((a) => a.kind);
    expect(notes()).toEqual([]);
    expect(notes('compare')).toEqual(['stat-gap']);
  });
  it('못 읽은 칸이 있으면 모든 점에서 앞선다고 하지 않는다', () => {
    const i = input({}, [press('speed', FRIEND), press('power', { skillPt: null })]);
    expect(trainingAdvice(i).pick).toMatchObject({ facts: { stat: 'speed' }, best: false });
  });
  it('안 눌러 본 우정 훈련은 추천이나 대안에 꼭 들어간다', () => {
    const buttons = { friendshipButtons: [false, true, false, false, false] };
    const races = [race('1', 20)];
    expect(plan(input({}, [press('power', buttons)]))[0]).toBe('press:stamina');
    expect(plan(input({ energy: 40 }, [press('power', { ...buttons, failRate: 9 })]))).toEqual([
      'rest:energy',
      'press:stamina',
    ]);
    const lit = press('speed', { ...FRIEND, friendshipButtons: [true, true, false, false, false] });
    expect(plan(input({ energy: 45 }, [lit]))).toEqual(['speed', 'press:stamina']);
    expect(plan(input({ goal: short }, [lit], { races }))).toEqual(['race!', 'press:stamina']);
  });
  it('누른 순서와 관계없이 같은 답이고, 모두 같으면 스탯 순이다', () => {
    const menus = [press('power'), press('speed'), press('stamina')];
    const all = [menus, [...menus].reverse(), [menus[1]!, menus[2]!, menus[0]!]];
    for (const m of all)
      expect(trainingAdvice(input({}, m))).toEqual(trainingAdvice(input({}, menus)));
    expect(plan(input({}, menus))).toEqual(['speed', null]);
  });
});
