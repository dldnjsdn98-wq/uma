/** 이번 턴의 기믹이 권하는 행동과 추천·대안(GDE-04 → TRN-13) */
import { describe, expect, it } from 'vitest';
import type { GimmickAction, Race } from '@uma/schema/data';
import { replay, type StatName } from '../training/index.ts';
import {
  trainingAdvice,
  type AdviceGroup,
  type AdviceInput,
  type AdviceTurn,
  type TrainingMenuRead,
  type TurnChoice,
} from './index.ts';

const STATS: StatName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];
const press = (selected: StatName, friends = 0, x: Partial<TrainingMenuRead> = {}) => ({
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
const MILE = {
  id: '1',
  nameKo: '레이스',
  grade: 'G1',
  terrain: 'turf',
  distance: 1600,
  schedule: [{ year: 2, month: 3, half: 2 }], // 30턴
} as unknown as Race;

const plan = (
  actions: GimmickAction[],
  t: Partial<AdviceTurn> = {},
  menus: TrainingMenuRead[] = [press('speed', 2)],
  x: Partial<AdviceInput> = {},
  ...off: AdviceGroup[]
) => {
  const input: AdviceInput = {
    state: replay([]),
    turn: {
      turn: 30,
      turnsLeft: 5,
      stats: [300, 300, 300, 300, 300],
      skillPt: 0,
      mood: 'good',
      energy: 60,
      ...t,
    },
    scenarioId: 'larc',
    trainee: 't',
    runnerCardId: 't',
    targetStats: null,
    gradeOf: () => null,
    skills: null,
    tiers: null,
    events: null,
    menus,
    races: [MILE],
    aptitudes: { turf: 7, dirt: 1, short: 5, mile: 7, middle: 6, long: 1 },
    gimmicks: [{ name: '기믹', actions }],
    ...x,
  };
  const text = (c: TurnChoice | null) =>
    !c
      ? '-'
      : (c.gimmick ? '*' : '') +
        (c.kind === 'training'
          ? c.facts.stat
          : c.kind === 'press'
            ? `press:${c.stats.join(',')}`
            : `${c.kind}:${c.why}`);
  const { pick, alt } = trainingAdvice(input, new Set(off));
  return `${text(pick)} / ${text(alt)}`;
};
const REST: GimmickAction = { kind: 'rest' };
const OUTING: GimmickAction = { kind: 'outing' };
const RACE: GimmickAction = { kind: 'race' };
const train = (stat?: StatName): GimmickAction => ({ kind: 'training', ...(stat ? { stat } : {}) });

describe('기믹이 권하는 행동', () => {
  it('추천이 되고, 원래 추천은 대안이 된다. 둘째 행동이 있으면 그것이 대안이다', () => {
    expect(plan([])).toBe('speed / -');
    expect(plan([OUTING])).toBe('*outing:gimmick / speed');
    expect(plan([REST, OUTING])).toBe('*rest:gimmick / *outing:gimmick');
    expect(plan([RACE])).toBe('*race:gimmick / speed');
    expect(plan([train('power')])).toBe('*press:power / speed');
    expect(plan([train('power')], {}, [press('speed', 2), press('power')])).toBe('*power / speed');
  });
  it('이미 추천인 행동이면 이유를 그대로 두고 기믹도 권한다고 알린다', () => {
    expect(plan([train('speed')])).toBe('*speed / -');
    expect(plan([train()])).toBe('*speed / -');
    expect(plan([train(), OUTING])).toBe('*speed / *outing:gimmick');
    // 개선문의 합숙 전 외출(35~36턴)은 T21이 가진 체력 채우기와 같은 행동이다
    expect(plan([OUTING], { turn: 36 })).toBe('*outing:refill / speed');
  });
  it('곧 버려질 섬 특훈권은 기믹보다 먼저다. 우정이 이유인 섬 특훈은 기믹 뒤에 선다', () => {
    const read = press('speed', 1, {
      islandSpecial: { state: 'ready', friends: 3, hint: false },
    });
    const near = {
      ...read,
      island: { gain: 90, left: 90, goal: 'ticket' as const, evalTurns: 9, done: false },
    };
    const at = (turn: number, menu = read) =>
      plan([REST], { turn }, [menu], { scenarioId: 'mujinto' });
    expect(at(30, near)).toBe('special:expiring / *rest:gimmick');
    expect(at(30)).toBe('*rest:gimmick / special:friendship');
    expect(at(36)).toBe('special:camp / *rest:gimmick');
    // 기믹도 외출을 권하면, 기다리는 외출의 이유를 그대로 둔다
    const save = { ...near, island: { ...near.island, left: 0, goal: 'plan' as const } };
    save.islandSpecial = { state: 'ready', friends: 1, hint: false };
    expect(plan([OUTING], {}, [save], { scenarioId: 'mujinto', races: [] })).toBe(
      'speed / *outing:save',
    );
    // 약한 훈련 대신 레이스를 권해도 같다: 레이스로도 특훈권이 버려질 수 있다
    expect(plan([OUTING], {}, [save], { scenarioId: 'mujinto' })).toBe('race:light / *outing:save');
    // 추천이 외출이어도 곧 잃는다는 대안은 기믹에 밀리지 않는다
    const t = { turn: 36, mood: 'bad' as const, energy: 90 };
    const bad = (a: GimmickAction[]) => plan(a, t, [read], { scenarioId: 'mujinto' });
    expect(bad([REST])).toBe('outing:low / special:camp');
    expect(bad([OUTING, REST])).toBe('*outing:low / special:camp');
  });
  it('체력이 넉넉하면 휴식·외출은 대안이다. 추천할 것이 없으면 대안만 내지 않는다', () => {
    expect(plan([OUTING], { energy: 90 })).toBe('speed / *outing:gimmick');
    expect(plan([OUTING], { energy: 90 }, [])).toBe('- / -');
    for (const [scenarioId, why] of [
      [null, 'low'],
      ['larc', 'gimmick'],
    ] as const)
      expect(plan([OUTING], { energy: 90, mood: 'bad' }, undefined, { scenarioId })).toBe(
        `*outing:${why} / speed`,
      );
    // 체력을 모르면 체력을 이유로 앞에 두지 않는다
    expect(plan([OUTING], { energy: null })).toBe('speed / *outing:gimmick');
    expect(plan([RACE], { energy: null })).toBe('speed / *race:gimmick');
    expect(plan([OUTING], { turn: 36, energy: 90 })).toBe('speed / *outing:refill');
  });
  it('체력이 50 이하면 휴식이 먼저고, 기믹의 훈련·레이스는 대안이다', () => {
    const tired = (a: GimmickAction, failRate: number) =>
      plan([a], { energy: 40 }, [press('speed', 0, { failRate })], { scenarioId: null });
    expect(tired(train('speed'), 9)).toBe('rest:energy / *speed');
    expect(tired(train('speed'), 16)).toBe('rest:energy / -');
    expect(tired(RACE, 16)).toBe('rest:energy / *race:gimmick');
    expect(tired(train('speed'), 0)).toBe('*speed / rest:energy');
    // 휴식이 없는 개선문도 같다
    const larc = (a: GimmickAction) => plan([a], { energy: 10 }, [press('speed', 1), press('wit')]);
    expect(larc(RACE)).toBe('speed / *race:gimmick');
    expect(larc(train('power'))).toBe('speed / *press:power');
  });
  it('실패율이 15%를 넘는 훈련은 기믹이 권해도 추천도 대안도 아니다(D386)', () => {
    const risky = press('power', 0, { failRate: 16 });
    expect(plan([train('power')], {}, [press('speed', 2), risky])).toBe('speed / -');
  });
  it('권한 훈련의 실패율을 못 읽었으면 그 훈련만 다시 묻는다(D417)', () => {
    const blind = (stat: StatName, friends = 0) => press(stat, friends, { failRate: null });
    // 우정, 쌓기, 힌트가 없어도 묻는다
    expect(plan([train('speed')], {}, [blind('speed')])).toMatch(/^\*press:speed /);
    // 실패율을 못 읽은 다른 훈련은 우정 훈련이어도 묻지 않는다
    expect(plan([train('speed')], {}, [blind('speed'), blind('power', 2)])).toMatch(
      /^\*press:speed /,
    );
    expect(plan([train('speed')], {}, [press('speed'), blind('power', 2)])).toMatch(/^\*speed /);
  });
  it('평가회 전에 계획을 채울 마지막 훈련은 기믹이 레이스를 권해도 대안에 남는다(D418)', () => {
    const chance = press('speed', 1, {
      island: { gain: 90, left: 0, goal: 'plan', evalTurns: 1, done: false },
      islandSpecial: { state: 'none', friends: null, hint: false },
    });
    const at = (a: GimmickAction[], t: Partial<AdviceTurn>, failRate = 0) =>
      plan(a, t, [{ ...chance, failRate }], { scenarioId: 'mujinto' });
    expect(at([], { energy: 40 }, 38)).toBe('outing:energy / speed');
    expect(at([RACE], { energy: 40 }, 38)).toBe('outing:energy / speed');
    // 기믹의 레이스가 추천 자리에 설 때도 남는다
    expect(at([], { mood: 'bad' })).toBe('outing:low / speed');
    expect(at([RACE], { mood: 'bad' })).toBe('*race:gimmick / speed');
  });
  it('이미 눌러 보라고 한 훈련을 기믹이 권해도 나누어 두 번 말하지 않고 대안을 남긴다(D418)', () => {
    const blue = { type: 'power', bond: 20, band: 'blue', hint: false, friendship: false } as const;
    const lit = press('power', 0, {
      partners: [blue, blue],
      friendshipButtons: [true, false, false, false, true],
    });
    const at = (a: GimmickAction[]) => plan(a, { energy: 40 }, [lit], { scenarioId: 'ura' });
    expect(at([])).toBe('press:speed,wit / rest:energy');
    expect(at([train('speed')])).toBe('press:speed,wit / rest:energy');
    // 추천이 말하지 않은 훈련이면 함께 알린다
    expect(at([train('guts')])).toContain('*press:guts');
  });
  it('목표의 레이스가 이번뿐이면 기믹보다 먼저다', () => {
    const goal = { text: null, status: 'short' as const, fansLeft: 100 };
    expect(plan([OUTING], { goal })).toBe('race:goal / *outing:gimmick');
  });
  it('안 눌러 본 우정 훈련은 여전히 추천이나 대안에 든다', () => {
    const lit = { friendshipButtons: [false, true, false, false, false] };
    expect(plan([OUTING], {}, [press('speed', 0, lit)])).toBe('*outing:gimmick / press:stamina');
    expect(plan([OUTING, REST], {}, [press('speed', 0, lit)])).toBe(
      '*outing:gimmick / press:stamina',
    );
    const base = [press('speed', 2, { friendshipButtons: [true, true, true, false, false] })];
    expect(plan([OUTING], { energy: 90 }, base)).toBe('speed / press:stamina,power');
    // 기믹이 그 가운데 하나를 권하면 나머지가 대안에 남는다
    expect(plan([train('power')], {}, base)).toBe('*press:power / press:stamina');
  });
  it('할 수 없는 행동은 빠진다: 레이스 날, 맞는 레이스가 없음, 합숙 중의 외출, 끈 종류', () => {
    expect(plan([OUTING], { turnsLeft: 0 }, [])).toBe('- / -');
    expect(plan([RACE], { turn: 31 })).toBe('speed / -');
    for (const scenarioId of ['ura', 'larc', 'mecha', null])
      expect(plan([OUTING], { turn: 38 }, undefined, { scenarioId })).toBe('speed / -');
    expect(plan([OUTING], {}, undefined, {}, 'condition')).toBe('speed / -');
    expect(plan([RACE], {}, undefined, {}, 'race')).toBe('speed / -');
    expect(plan([OUTING], {}, undefined, {}, 'scenario')).toBe('speed / -');
  });
  it('어느 훈련이든인데 아는 훈련이 없거나, 행동을 정하지 않은 기믹이면 말하지 않는다', () => {
    expect(plan([train()], {}, [])).toBe('- / -');
    // 눌러 봤으면 특별한 이유가 없어도 가장 나은 것이다
    expect(plan([train()], {}, [press('wit', 0, { skillPt: 9 }), press('guts')])).toBe('*wit / -');
    expect(plan([], {}, undefined, { gimmicks: [{ name: '스킬 고르기' }] })).toBe('speed / -');
  });
  it('추천과 대안은 같은 행동이 아니다', () => {
    const all = [REST, OUTING, RACE, train(), ...STATS.map(train)];
    for (const a of all)
      for (const b of all)
        for (const energy of [30, 60, 90]) {
          const [pick, alt] = plan([a, b], { energy }, [press('speed', 2), press('wit')])
            .replaceAll('*', '')
            .split(' / ');
          expect(pick).not.toBe(alt);
        }
  });
});
