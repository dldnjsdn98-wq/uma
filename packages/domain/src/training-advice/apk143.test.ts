/** APK 143 점검(무인도 44턴)에서 나온 추천의 결함: D332, D336, D337, D338, 합숙 마지막 턴의 실패율 */
import { describe, expect, it } from 'vitest';
import { latestTurn, replay, type StatName, type TrainingEntry } from '../training/index.ts';
import {
  trainingAdvice,
  type AdviceInput,
  type AdviceTurn,
  type TrainingMenuRead,
} from './index.ts';

const STATS: StatName[] = ['speed', 'stamina', 'power', 'guts', 'wit'];
type Faces = NonNullable<TrainingMenuRead['partners']>;
const low = (n: number): Faces =>
  Array.from({ length: n }, () => ({
    type: 'guts' as const,
    bond: 20,
    band: 'blue' as const,
    hint: false,
    friendship: false,
  }));
const friends = (n: number): Faces =>
  low(n).map((f) => ({ ...f, bond: 90, band: 'orange' as const, friendship: true }));
const menu = (selected: StatName, x: Partial<TrainingMenuRead> = {}): TrainingMenuRead => ({
  selected,
  gains: STATS.map((s) => (s === selected ? 20 : 0)),
  skillPt: 5,
  failRate: 0,
  partners: [],
  friendshipButtons: STATS.map(() => false),
  hintButtons: STATS.map(() => false),
  ...x,
});
/** 스피드 우정 훈련 */
const hot = (x: Partial<TrainingMenuRead> = {}) =>
  menu('speed', {
    partners: friends(1),
    friendshipButtons: STATS.map((s) => s === 'speed'),
    ...x,
  });
const at = (
  menus: TrainingMenuRead[],
  t: Partial<AdviceTurn> = {},
  x: Partial<AdviceInput> = {},
) => {
  // 단추는 어느 훈련을 눌러도 같다
  const lit = STATS.map((_, k) => menus.some((r) => r.friendshipButtons?.[k]));
  const marks = STATS.map((_, k) => menus.some((r) => r.hintButtons?.[k]));
  return trainingAdvice({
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
    scenarioId: 'mujinto',
    trainee: 't',
    runnerCardId: 't',
    targetStats: { speed: 1200, stamina: 1200, power: 1200, guts: 1200, wit: 1200 },
    gradeOf: () => null,
    skills: null,
    tiers: null,
    events: null,
    menus: menus.map((r) => ({ ...r, friendshipButtons: lit, hintButtons: marks })),
    races: [],
    ...x,
  });
};

it('화면에서 더 나은 칸이 하나라도 있으면 모든 면에서 앞선다고 하지 않는다(D336)', () => {
  const best = (other: Partial<TrainingMenuRead>) => {
    const { pick } = at([hot(), menu('power', other)]);
    expect(pick).toMatchObject({ kind: 'training', facts: { stat: 'speed' } });
    return pick?.kind === 'training' && pick.best;
  };
  expect(best({})).toBe(true);
  expect(best({ partners: low(1) })).toBe(false);
  expect(best({ hintButtons: STATS.map((s) => s === 'power') })).toBe(false);
  expect(best({ gains: [0, 0, 20, 1, 0] })).toBe(false);
  expect(best({ skillPt: 6 })).toBe(false);
  // 못 읽은 칸이 있으면 모른다
  expect(best({ skillPt: null })).toBe(false);
});

it('대안에서는 쌓을 서포트의 실제 인원으로 견준다(D338)', () => {
  // 주니어의 무인도에서는 우정 쌓기가 먼저다(`bond-first.test.ts`)
  const { alt } = at(
    [hot({ partners: [...friends(1), ...low(1)] }), menu('power', { partners: low(2) })],
    { turn: 30 },
  );
  expect(alt).toMatchObject({ facts: { stat: 'power' }, versus: { better: 'bond', by: 1 } });
});

describe('실패율을 못 읽은 훈련(D337)', () => {
  const veiled = hot({ failRate: null });
  const built = menu('power', { failRate: 3, partners: low(2) });
  it('읽으면 추천이 바뀔 수 있으면 다시 눌러 보게 하고, 읽은 것에서 고른 추천은 대안에 둔다', () => {
    const { pick, alt } = at([veiled, built], { turn: 30 });
    expect(pick).toMatchObject({ kind: 'press', why: 'reread', stats: ['speed'] });
    expect(alt).toMatchObject({ kind: 'training', facts: { stat: 'power' } });
  });
  it('실패하지 않는다고 쳐도 뒤에 설 훈련은 묻지 않는다', () => {
    const { pick } = at([hot(), menu('wit', { failRate: null })]);
    expect(pick).toMatchObject({ kind: 'training', facts: { stat: 'speed' } });
  });
  it('추천한 훈련의 실패율을 못 읽었으면 같은 훈련을 대안으로 되풀이하지 않는다', () => {
    const { pick, alt } = at([veiled]);
    expect(pick).toMatchObject({ kind: 'press', why: 'reread', stats: ['speed'] });
    expect(alt?.kind).not.toBe('training');
  });
  it('안 눌러 본 우정 훈련은 대안에 남는다', () => {
    const lit = STATS.map((s) => s !== 'stamina' && s !== 'guts');
    const { pick, alt } = at([
      hot({ failRate: null, partners: friends(2), friendshipButtons: lit }),
      menu('power', { partners: friends(1), friendshipButtons: lit }),
    ]);
    expect(pick).toMatchObject({ kind: 'press', why: 'reread', stats: ['speed'] });
    expect(alt).toMatchObject({ kind: 'press', why: 'friendship', stats: ['wit'] });
  });
  it('출주표에 있는 턴에는 묻지 않고, 대안은 읽은 것에서 고른다', () => {
    const entry = { turn: 20, raceId: '1' };
    const state = { ...replay([]), entries: [entry] } as unknown as AdviceInput['state'];
    const { pick, alt } = at([veiled, built], {}, { state });
    expect(pick).toMatchObject({ kind: 'race', why: 'entry' });
    expect(alt).toMatchObject({ kind: 'training', facts: { stat: 'power' } });
  });
  it('기믹이 권한 훈련을 못 읽었으면 그 훈련을 다시 눌러 보게 하고 기믹의 이름을 남긴다', () => {
    const gimmicks = [
      { name: '기믹', actions: [{ kind: 'training' as const, stat: 'speed' as const }] },
    ];
    const { pick } = at([veiled, built], {}, { gimmicks });
    expect(pick).toMatchObject({ kind: 'press', why: 'reread', stats: ['speed'] });
    expect(pick?.gimmick).toBe('기믹');
  });
  it('추천도 이유도 없이 모두 못 읽었으면 묻지 않는다', () => {
    expect(at([menu('wit', { failRate: null })]).pick).toBeNull();
  });
  it('체력이 낮아도 먼저 다시 눌러 보고, 가장 낮은 실패율을 말하지 않는다', () => {
    const { pick, alt } = at(
      [menu('power', { failRate: 27, partners: low(2) }), menu('wit', { failRate: null })],
      { energy: 40 },
    );
    expect(pick).toMatchObject({ kind: 'press', why: 'reread', stats: ['wit'] });
    expect(alt).toMatchObject({ kind: 'rest', why: 'energy', minFail: null });
  });
});

it('데뷔전 턴에는 레이스만 할 수 있어 아무것도 권하지 않는다(D332)', () => {
  for (const t of [
    { turn: 12, turnsLeft: null },
    { turn: 20, turnsLeft: 0 },
  ]) {
    const { pick, alt } = at([], { ...t, energy: 30, mood: 'worst' });
    expect([pick, alt]).toEqual([null, null]);
  }
  // 남은 턴을 못 읽어 턴 12로 짐작했는데 훈련을 눌러 봤으면 짐작이 틀린 것이다
  expect(at([hot()], { turn: 12, turnsLeft: null }).pick).toMatchObject({
    facts: { stat: 'speed' },
  });
});

it('무인도 본육성은 합숙 마지막 턴에만 우정 훈련의 실패율 17%까지 감수한다', () => {
  const pick = (turn: number, failRate: number, x: Partial<AdviceInput> = {}) =>
    at([hot({ failRate })], { turn, energy: 42 }, x).pick?.kind;
  for (const turn of [40, 64]) {
    expect(pick(turn, 17)).toBe('training');
    expect(pick(turn, 18)).toBe('rest');
    expect(pick(turn, 17, { factorRun: true })).toBe('rest');
    expect(pick(turn, 17, { scenarioId: 'ura' })).toBe('rest');
  }
  for (const turn of [39, 63, 50]) expect(pick(turn, 17)).not.toBe('training');
});

it('특훈권이 곧 버려지는 턴의 레이스에는 그 사실이 붙는다', () => {
  const races = [
    {
      id: '1',
      nameKo: 'G1',
      grade: 'G1',
      terrain: 'turf',
      distance: 1600,
      schedule: [{ year: 2, month: 3, half: 2 }],
    },
  ] as unknown as NonNullable<AdviceInput['races']>;
  const aptitudes = { turf: 7, dirt: 1, short: 5, mile: 7, middle: 6, long: 1 };
  const race = (left: number) =>
    at(
      [
        hot({
          island: { gain: 60, left, goal: 'ticket', evalTurns: 6, done: false },
          islandSpecial: { state: 'ready', friends: 0, hint: false },
        }),
      ],
      { turn: 30 },
      { races, aptitudes },
    ).pick;
  expect(race(0)).toMatchObject({ kind: 'race', ticket: true });
  expect(race(400)).toMatchObject({ kind: 'race' });
  expect(race(400)).not.toHaveProperty('ticket');
});

/** HUD를 차례로 읽은 뒤의 추천 */
const after = (huds: [date: string, turnsLeft: number | null][], menus: TrainingMenuRead[]) => {
  const log = huds.map(([dateText, turnsLeft], k): TrainingEntry => ({
    kind: 'hud',
    key: `c:${k}`,
    at: k,
    seq: k,
    dateText,
    turnsLeft,
    stats: STATS.map(() => 200 + k),
    skillPt: 100,
    moodText: '저조',
    energy: 30,
  }));
  const turn = latestTurn(replay(log))!;
  const { pick, alt } = at(menus, turn);
  return { turn: turn.turn, pick: pick?.kind ?? null, alt: alt?.kind ?? null };
};
it("'실전'인 날에는 앞에서 눌러 본 훈련이 남아 있어도 권하지 않고, 다음 턴에 돌아온다(D332)", () => {
  const none = { pick: null, alt: null };
  const debut: [string, number][] = [
    ['주니어급 데뷔 이전', 1],
    ['주니어급 데뷔 이전', 0],
  ];
  const goal: [string, number][] = [
    ['클래식급 4월 전반', 1],
    ['클래식급 4월 후반', 0],
  ];
  for (const menus of [[], [hot()]]) {
    expect(after(debut, menus)).toEqual({ turn: 12, ...none });
    expect(after(goal, menus)).toEqual({ turn: 32, ...none });
    // 파이널즈는 훈련하는 턴과 레이스 날의 턴 번호가 같다
    const finals: [string, number][] = [
      ['파이널즈 예선', 1],
      ['파이널즈 예선', 0],
    ];
    expect(after(finals, menus)).toEqual({ turn: 73, ...none });
  }
  expect(after([...debut, ['주니어급 7월 전반', 11]], []).pick).not.toBeNull();
  expect(after([...goal, ['클래식급 5월 전반', 2]], []).pick).not.toBeNull();
});
