/** 추천·대안의 이유(TRN-13 4단계): 40자 안, 화면에서 읽은 값 */
import { describe, expect, it } from 'vitest';
import type {
  RaceChoice,
  EntryChoice,
  TrainingFacts,
  TurnChoice,
} from '@uma/domain/training-advice';
import { FACTOR_POINTS, STYLED_SCENARIOS, TRAINING_POINTS } from '@uma/domain/training-advice';
import scenarios from '../../../../data/generated/scenarios.json';
import raceData from '../../../../data/generated/races.json';
import { choiceText, REASON_MAX } from './choice-text.ts';
import { planViews } from './view.ts';

const LONG = '골드 시티의 아주 긴 이름';
const text = (c: TurnChoice) => choiceText(c, (id) => (id === 's1' ? '타마모 크로스' : LONG));
const facts = (x: Partial<TrainingFacts> = {}): TrainingFacts => ({
  stat: 'speed',
  plan: null,
  friendship: false,
  friends: null,
  bond: 0,
  bondMore: false,
  hint: null,
  fill: null,
  fills: {},
  skillPt: 10,
  needPt: null,
  failRate: 0,
  safeFail: 10,
  shown: { friends: 0, bond: 0, mark: false, gain: 10 },
  unknown: [],
  ...x,
});
type Training = Extract<TurnChoice, { kind: 'training' }>;
const training = (x: Partial<TrainingFacts>, y: Partial<Training> = {}): Training => ({
  kind: 'training',
  facts: facts(x),
  seen: 5,
  fillsMost: null,
  onlySafe: false,
  best: false,
  ...y,
});
const race = (x: Partial<RaceChoice> = {}): RaceChoice => ({
  kind: 'race',
  why: 'goal',
  last: false,
  fansLeft: null,
  milestone: null,
  cost: null,
  streakRisk: false,
  terrain: 'turf',
  distance: 'middle',
  names: ['a'],
  ...x,
});

describe('이유', () => {
  it.each<[TurnChoice, string, string]>([
    [
      { kind: 'rest', why: 'energy', energy: 42, minFail: null },
      '휴식',
      '체력 42%예요. 50 이하면 훈련이 실패할 수 있어요',
    ],
    [
      { kind: 'rest', why: 'energy', energy: 30, minFail: 38 },
      '휴식',
      '체력 30%, 눌러 본 훈련은 실패율이 38%부터예요',
    ],
    [
      { kind: 'rest', why: 'camp', energy: 65 },
      '휴식',
      '체력 65%예요. 7월 합숙 전에 채워 두면 좋아요',
    ],
    [race({ why: 'first' }), '레이스: a', '우정 훈련 2명이 안 되면 레이스로 성적 Pt를 모아요'],
    [
      race({ why: 'weak' }),
      '레이스: a',
      '눌러 본 훈련에 우정·핵심 힌트가 없어요. 잔디·중거리 적성이 맞아요',
    ],
    [
      { kind: 'outing', why: 'gimmick', gimmick: '합숙 직전 체력 회복' },
      '외출',
      '공략이 권하는 때예요: 합숙 직전 체력 회복',
    ],
    [
      { kind: 'rest', why: 'gimmick', gimmick: '아주 긴 이름'.repeat(6) },
      '휴식',
      '공략이 권하는 때예요: 아주 긴 이름아주 긴 이름아주 긴 이름아주 긴…',
    ],
    [
      { kind: 'press', why: 'gimmick', stats: ['wit'], names: [], gimmick: '지침' },
      '지능 눌러 보기',
      '공략이 권하는 때예요: 지침',
    ],
    [{ ...training({ failRate: 12 }), gimmick: '지침' }, '스피드', '공략이 권하지만 실패 12%예요'],
    [
      { kind: 'special', why: 'friendship', friends: 3, hint: false },
      '섬 특훈',
      '우정 훈련 3명이에요. 섬 특훈은 우정이 많을수록 좋아요',
    ],
    [
      { kind: 'special', why: 'expiring', friends: 1, hint: true },
      '섬 특훈',
      '다음 특훈권이 곧 나와요. 그 전에 쓰지 않으면 버려져요',
    ],
    [
      { kind: 'special', why: 'camp', friends: 0, hint: false },
      '섬 특훈',
      '클래식 합숙이 시작되면 특훈권이 사라져요. 지금 쓰세요',
    ],
    // 다음 턴의 목표 레이스로 버려짐(D397)
    [
      { kind: 'special', why: 'expiring', friends: 1, hint: false, race: 'any' },
      '섬 특훈',
      '다음 턴이 레이스예요. 지금 안 쓰면 특훈권이 버려져요',
    ],
    [
      { kind: 'special', why: 'expiring', friends: 1, hint: false, race: 'training' },
      '섬 특훈',
      '지금 훈련하면 다음 턴 레이스로 특훈권이 버려져요',
    ],
    [
      { ...training({ friendship: true, friends: 2, failRate: 3 }), ticket: 'race' },
      '스피드',
      '우정 훈련 2명, 실패 3%, 다음 레이스로 특훈권이 버려져요',
    ],
    // 시니어 합숙 뒤(T28 G5)
    [
      { kind: 'special', why: 'final', friends: 0, hint: false },
      '섬 특훈',
      '파이널즈 전에 쓸 수 있는 마지막 턴이에요. 지금 쓰세요',
    ],
    [
      { kind: 'special', why: 'leftover', friends: 2, hint: false },
      '섬 특훈',
      '우정 훈련 2명이에요. 남은 특훈권은 12월까지 쓰세요',
    ],
    // 우정 1명보다 크게 오름(T28 G8)
    [
      training({}, { over: { stat: 'wit', by: 77 } }),
      '스피드',
      '우정 1명인 지능보다 스탯이 77 더 올라요',
    ],
    [
      training({ failRate: 10 }, { over: { stat: 'stamina', by: 120 } }),
      '스피드',
      '실패 10%, 우정 1명인 스태미나보다 스탯이 120 더 올라요',
    ],
    // 터커와의 외출(T28 G6)
    [
      { kind: 'outing', why: 'energy', energy: 42, specialty: true },
      '외출',
      '체력 42%예요. 터커 외출이면 다음 턴 특기율도 올라요',
    ],
    [
      { kind: 'special', why: 'spare', friends: 3, hint: false },
      '섬 특훈',
      '우정 훈련 3명이에요. 특훈권은 아껴 둬도 돼요',
    ],
    [
      race({ why: 'fans', milestone: { turn: 51, fans: 60_000 } }),
      '레이스: a',
      '시니어 2월 전반까지 팬 6만이 필요해요',
    ],
    [
      { kind: 'outing', why: 'refill', energy: 62 },
      '외출',
      '체력 62%예요. 7월 원정 전에 외출로 채워 두세요',
    ],
    [
      { kind: 'outing', why: 'energy', energy: 42 },
      '외출',
      '체력 42%예요. 외출이 남아 있으면 외출로 채워 두세요',
    ],
    [
      race({ why: 'light', terrain: 'dirt' }),
      '레이스: a',
      '눌러 본 훈련에 우정과 스킬 Pt가 적어요. 더트·중거리 적성이 맞아요',
    ],
    [
      race({ why: 'recover', recover: 20 }),
      '레이스: a',
      '턴이 끝나면 평가회가 체력을 20 회복해 줘요',
    ],
    [
      { kind: 'press', why: 'reread', stats: ['speed', 'wit'], names: [] },
      '스피드, 지능 다시 눌러 보기',
      '실패율을 못 읽었어요. 다시 눌러 확인해 보세요',
    ],
    [
      { kind: 'outing', why: 'save', tucker: 'photo' },
      '외출',
      '발전 Pt를 아끼고 우정이 더 모일 때 섬 특훈을 노려요',
    ],
    [
      { kind: 'outing', why: 'low', mood: 'bad' },
      '외출',
      '의욕이 저조예요. 외출하면 의욕이 오를 수 있어요',
    ],
    [
      race({ fansLeft: 3752, distance: 'mile' }),
      '레이스: a',
      '목표까지 팬 3,752명 모자라요. 잔디·마일 적성이 맞아요',
    ],
    [race({ last: true }), '레이스: a', '목표의 팬 수가 모자라요. 맞는 레이스는 이번 턴뿐이에요'],
    [
      { kind: 'press', why: 'friendship', stats: ['speed', 'wit'], names: [] },
      '스피드, 지능 눌러 보기',
      '무지개 테두리가 떴어요. 눌러서 상승량을 확인해 보세요',
    ],
    [
      training({ friendship: true, friends: 2, fill: 40 }, { fillsMost: 'speed' }),
      '스피드',
      '우정 훈련 2명, 모자란 스피드를 가장 많이 채워요',
    ],
    [
      training({ friendship: true, friends: 1 }, { best: true }),
      '스피드',
      '우정 훈련, 눌러 본 훈련 중 모든 면에서 앞서요',
    ],
    [training({ bond: 3 }), '스피드', '우정 쌓을 서포트 3명, 클래식 6월까지 쌓아 두면 좋아요'],
    [training({ plan: 1 }), '스피드', '평가회까지 1턴, 이번에 건설 계획을 채워요'],
    [
      training({ hint: { supportId: 's1', names: ['충동'] } }),
      '스피드',
      '타마모 크로스 힌트, 남은 핵심 힌트를 받을 수도 있어요',
    ],
    [
      training(
        { stat: 'power', failRate: 12 },
        { versus: { better: 'fill', by: 6, worse: 'fail' } },
      ),
      '파워',
      '모자란 스탯을 6 더 채우지만 실패 12%예요',
    ],
    [
      training({ failRate: null }, { versus: { better: 'skillPt', by: 4, worse: 'friendship' } }),
      '스피드',
      '스킬 Pt가 4 많지만 실패율을 못 읽었어요',
    ],
    [training({ fill: 18 }, { fillsMost: 'all' }), '스피드', '모자란 스탯을 가장 많이 채워요'],
  ])('%#', (c, title, reason) => expect(text(c)).toMatchObject({ title, reason }));

  it('이유가 겹치고 이름이 길어도 40자를 넘지 않는다. 첫 이유와 실패율은 남는다', () => {
    const hint = { supportId: 'long', names: [LONG, LONG] };
    const long: string[] = [];
    for (const plan of [null, 12])
      for (const friends of [null, 1, 5])
        for (const bond of [0, 5])
          for (const h of [null, hint, { ...hint, supportId: null }])
            for (const failRate of [0, 100, null])
              for (const flag of [
                { fillsMost: 'stamina' },
                { fillsMost: 'all' },
                { best: true },
                { onlySafe: true },
                {},
              ] as Partial<Training>[]) {
                const { reason } = text(
                  training(
                    {
                      stat: 'stamina',
                      plan,
                      friendship: friends != null,
                      friends,
                      bond,
                      bondMore: true,
                      hint: h,
                      fill: 188,
                      failRate,
                    },
                    flag,
                  ),
                );
                if (reason.length > REASON_MAX) long.push(reason);
                if (friends != null && plan == null) expect(reason).toMatch(/^우정 훈련/);
                if (failRate === 100) expect(reason).toContain('실패 100%');
              }
    for (const better of TRAINING_POINTS)
      for (const worse of TRAINING_POINTS)
        for (const by of [100, null]) {
          const { reason } = text(training({ failRate: 100 }, { versus: { better, by, worse } }));
          if (reason.length > REASON_MAX) long.push(reason);
        }
    for (const c of [
      { kind: 'press', why: 'hint', stats: ['wit'], names: [LONG, LONG] },
      { kind: 'rest', why: 'energy', energy: 50, minFail: 100 },
      { kind: 'rest', why: 'mood', mood: 'worst' },
      {
        kind: 'race',
        last: true,
        fansLeft: 120000,
        terrain: 'dirt',
        distance: 'middle',
        names: [LONG],
      },
      {
        kind: 'race',
        last: false,
        fansLeft: 120000,
        terrain: 'dirt',
        distance: 'middle',
        names: [LONG],
      },
    ] as TurnChoice[])
      if (text(c).reason.length > REASON_MAX) long.push(text(c).reason);
    expect(long).toEqual([]);
  });
  it('몇 명 차이인지 모르면 숫자를 말하지 않는다(D419)', () => {
    const reason = (better: 'bond' | 'friendship', by: number | null) =>
      text(training({}, { versus: { better, by, worse: 'skillPt' } })).reason;
    expect(reason('bond', 2)).toBe('우정 쌓을 서포트가 2명 많지만 스킬 Pt가 적어요');
    expect(reason('bond', null)).toBe('우정 쌓을 서포트가 있지만 스킬 Pt가 적어요');
    expect(reason('friendship', null)).toBe('우정 훈련이지만 스킬 Pt가 적어요');
  });
  it('다섯을 다 눌러 보지 않았으면 몇 개 중인지 적는다', () => {
    expect(text(training({}, { seen: 3 })).scope).toBe('눌러 본 3개 중');
    expect(text(training({}))).not.toHaveProperty('scope');
    // 덜 눌러 본 훈련은 그 옆에 붙고, 이유는 그대로다(T25)
    const more = text({ ...training({}, { seen: 2 }), more: 'wit' });
    expect(more.scope).toBe('눌러 본 2개 중 · 지능도 눌러 보기');
    expect(more.reason).toBe(text(training({}, { seen: 2 })).reason);
    expect(more.help).toContain('지능 훈련의 서포트와 상승량을 보면');
  });
});

describe('시나리오의 ⓘ', () => {
  const helpOf = (scenario?: string | null) => {
    const plan = { first: null, pick: race({ cost: 20 }), alt: race(), notes: [] };
    const none = () => undefined;
    return planViews(scenario === undefined ? plan : { ...plan, scenario }, {
      full: none,
      short: none,
    }).map((v) => v.help);
  };
  it('규칙이 있는 시나리오마다 한 줄이 있고 추천에만 붙는다', () => {
    const ids = scenarios.items.map((s) => s.id);
    for (const id of STYLED_SCENARIOS) {
      expect(ids).toContain(id);
      expect(helpOf(id)[0]).toContain('이 시나리오에서는: ');
      expect(helpOf(id)[1]).not.toContain('시나리오');
    }
  });
  it('규칙이 없으면 공통 순서라고 적고, 껐으면 적지 않는다', () => {
    expect(helpOf(null)[0]).toContain('공통 순서');
    expect(helpOf()[0]).not.toContain('시나리오');
  });
  it('레이스의 ⓘ: 체력은 아는 시나리오에서만, 이어 나갈 때의 불이익은 있을 수 있는 턴에만', () => {
    const help = (x: Partial<RaceChoice>) => text(race(x)).help;
    expect(help({ cost: 20, streakRisk: true })).toMatch(/체력을 기본 20 써요.*이어 나가면/);
    expect(help({})).toContain('체력 소모는 아직 몰라요');
    expect(help({})).not.toContain('이어 나가면');
  });
  it('이어 나간 수를 알면 그 수를 적고, 목표까지 계승이 남았으면 이번뿐이라고 하지 않는다(T25)', () => {
    expect(text(race({ streakRisk: true, inRow: 2 })).help).toContain('적어도 2번 이어 나갔어요');
    expect(text(race({ streakRisk: true })).help).toContain('몇 번째인지는 몰라요');
    expect(text(race({ last: true })).reason).toContain('이번 턴뿐');
    expect(text(race({ last: true, mayGrow: true })).reason).not.toContain('이번 턴뿐');
  });
});

describe('스킬 Pt가 모자랄 때', () => {
  it('훈련의 이유가 되고, 모자란 양은 ⓘ에 적는다', () => {
    const best = text(training({ needPt: 1280 }, { fillsMost: 'skillPt' }));
    expect(best.reason).toBe('스킬 Pt가 가장 많아요. 스킬을 살 Pt가 모자라요');
    expect(text(training({ needPt: 90 }, { fillsMost: 'skillPt', best: true })).reason).toBe(
      best.reason,
    );
    expect(best.help).toContain('스킬 Pt가 적어도 1,280 모자라요');
    expect(text(training({ needPt: 90, failRate: 3 })).reason).toBe(
      '스킬 Pt를 10 받지만 실패 3%예요',
    );
    expect(text(training({ needPt: 90, fill: 18 }, { fillsMost: 'all' })).reason).toBe(
      '모자란 스탯을 가장 많이 채워요',
    );
    // 인자작인데 모자란지 모르면 모자라다고 하지 않는다
    expect(text(training({ needPt: 0 })).help).not.toContain('모자라요');
    const points = text(race({ why: 'points' })).reason;
    expect(points).toBe('스킬을 살 Pt가 모자라요. 레이스로도 Pt를 모을 수 있어요');
    expect(points.length).toBeLessThanOrEqual(REASON_MAX);
  });
});

describe('인자작의 이유', () => {
  const say = (c: TurnChoice) =>
    choiceText(c, (id) => (id === 's1' ? '타마모 크로스' : LONG), true);
  const hint = { supportId: 's1', names: ['스킬 가', '스킬 나'] };
  it.each<[TurnChoice, string]>([
    [training({ hint }), '타마모 크로스 힌트, 못 받은 힌트 스킬 가 외 1개'],
    [
      training({ hint: { ...hint, supportId: null }, failRate: 3 }),
      '실패 3%, 못 받은 힌트 스킬 가 외 1개',
    ],
    [training({ needPt: 0 }, { fillsMost: 'skillPt' }), '스킬 Pt가 가장 많아요'],
    [training({ needPt: 0 }), '스킬 Pt를 10 받아요'],
    [training({ failRate: 12, needPt: 0 }), '스킬 Pt를 10 받지만 실패 12%예요'],
    [
      training({ hint }, { versus: { better: 'hint', by: 1, worse: 'friendship' } }),
      '못 받은 힌트를 받을 수도 있지만 우정 훈련 서포트가 적어요',
    ],
    [
      training({ friendship: true }, { versus: { better: 'friendship', by: 2, worse: 'hint' } }),
      '우정 서포트가 2명 더 있지만 이 훈련에는 받을 힌트가 없어요',
    ],
    [
      { kind: 'press', why: 'hint', stats: ['wit'], names: ['스킬 가', '스킬 나'] },
      '힌트 표시가 떴어요. 못 받은 힌트: 스킬 가 외 1개',
    ],
  ])('%#', (c, want) => expect(say(c).reason).toBe(want));
  it('긴 이름과 여러 이유가 겹쳐도 40자 안이고, 핵심이라고 하지 않는다', () => {
    const names = Array.from({ length: 30 }, (_, k) => `아주아주 긴 스킬의 이름 ${k}`);
    for (const supportId of ['s2', null])
      for (const friendship of [true, false])
        for (const bond of [0, 3])
          for (const failRate of [0, 12, null])
            for (const plan of [null, 1]) {
              const f = {
                hint: { supportId, names },
                friendship,
                friends: 3,
                bond,
                bondMore: true,
              };
              const c = training({ ...f, failRate, plan });
              expect(say(c).reason.length).toBeLessThanOrEqual(REASON_MAX);
              expect(say(c).reason + say(c).help).not.toContain('핵심');
              for (const better of FACTOR_POINTS)
                for (const worse of FACTOR_POINTS)
                  expect(
                    say({ ...c, versus: { better, by: 100, worse } }).reason.length,
                  ).toBeLessThanOrEqual(REASON_MAX);
            }
    expect(
      say({ kind: 'press', why: 'hint', stats: ['wit'], names }).reason.length,
    ).toBeLessThanOrEqual(REASON_MAX);
  });
});

describe('출주표의 레이스', () => {
  const entry = (x: Partial<EntryChoice> = {}): EntryChoice => ({
    kind: 'race',
    why: 'entry',
    raceId: '1',
    name: '사츠키상',
    cost: null,
    lowEnergy: null,
    streak: null,
    ...x,
  });
  it('이름과 이유를 말하고, 낮은 체력과 연속 출전은 ⓘ에 적는다', () => {
    expect(text(entry())).toMatchObject({
      title: '레이스: 사츠키상',
      reason: '출주표에 넣은 레이스예요',
    });
    expect(text(entry({ name: null }))).toMatchObject({
      title: '레이스',
      reason: '출주표에 넣은 레이스예요',
    });
    expect(text(entry()).help).not.toMatch(/낮아요|이어 나가면/);
    const { help } = text(entry({ lowEnergy: 32, streak: 'table' }));
    expect(help).toContain('체력이 32%로 낮아요');
    expect(help).toContain('앞 턴에도 출주표가 있어요');
    expect(text(entry({ streak: 'unknown' })).help).toContain('이어 나가면');
  });
  it('실제 레이스 이름은 모두 제목이나 40자 안의 이유에 그대로 들어간다', () => {
    for (const { nameKo } of raceData.items) {
      const { title, reason } = text(entry({ name: nameKo }));
      expect(reason.length).toBeLessThanOrEqual(REASON_MAX);
      expect(`${title} ${reason}`).toContain(nameKo);
    }
  });
});

describe('시니어 4월 기준의 이사장 우정(B10a)', () => {
  const say = (director?: 'met' | 'short') =>
    text(
      race({ why: 'fans', milestone: { turn: 55, fans: 70_000, ...(director && { director }) } }),
    );
  it('ⓘ에만 적고, 모르면 전과 같다. 팬 수는 여전히 모른다고 한다', () => {
    const plain = say();
    expect(plain.help).not.toContain('이사장');
    for (const d of ['met', 'short'] as const) {
      expect(say(d)).toMatchObject({ title: plain.title, reason: plain.reason });
      expect(say(d).help).toContain('고유 스킬 레벨이 오르는 팬 수예요. 이미 채웠는지는');
    }
    expect(say('met').help).toMatch(/이사장 우정은 채웠어요$/);
    expect(say('short').help).toMatch(/마지막으로 본 이사장 우정은 모자랐어요$/);
  });
});

describe('레이스에 필요한 팬 수(T25)', () => {
  const say = (x: Partial<RaceChoice>, gimmick?: string) =>
    text({
      ...race({ names: ['가', '나'], needs: [20_000, null], ...x }),
      ...(gimmick ? { gimmick } : {}),
    });
  it.each<[Partial<RaceChoice>, string]>([
    [{ why: 'weak' }, '눌러 본 훈련에 우정·핵심 힌트가 없어요. 팬 20,000명 필요'],
    [{ why: 'light' }, '눌러 본 훈련에 우정과 스킬 Pt가 적어요. 팬 20,000명 필요'],
    [{ why: 'points' }, '스킬을 살 Pt가 모자라요. 팬 20,000명 필요'],
    [{ why: 'first' }, '우정 훈련이 적으면 레이스가 먼저예요. 팬 20,000명 필요'],
    [
      { why: 'recover', recover: 20 },
      '턴이 끝나면 평가회가 체력을 20 회복해 줘요. 팬 20,000명 필요',
    ],
    [{ why: 'goal', last: true }, '목표의 팬 수가 모자라요. 팬 20,000명 필요'],
    [
      { why: 'fans', milestone: { turn: 72, fans: 120_000 } },
      '시니어 12월 후반까지 팬 12만이 필요해요. 출전은 20,000명부터',
    ],
  ])('이유 뒤에 붙고 40자를 넘지 않는다: %#', (x, want) => {
    const { reason } = say(x);
    expect(reason).toBe(want);
    expect(reason.length).toBeLessThanOrEqual(REASON_MAX);
  });
  it('이번 턴뿐이라는 말은 자리가 없으면 ⓘ로 간다', () => {
    expect(say({ last: true }).help).toContain('맞는 레이스는 이번 턴뿐이에요');
  });
  it('긴 기믹 이름은 줄이고, 필요한 팬 수는 남긴다', () => {
    const { reason } = say(
      { why: 'gimmick' },
      '아주아주 길어서 한 줄에 다 들어가지 않는 기믹의 이름입니다',
    );
    expect(reason.length).toBeLessThanOrEqual(REASON_MAX);
    expect(reason).toMatch(/팬 20,000명 필요$/);
  });
  it('ⓘ에는 모르는 레이스마다 적고, 모두 넉넉하면 전과 같다', () => {
    expect(say({ why: 'weak' }).help).toContain('가(팬 20,000명 필요), 나.');
    const plain = text(race({ why: 'weak', names: ['가', '나'] }));
    expect(plain.reason).not.toContain('명 필요');
    expect(plain.help).not.toContain('명 필요');
    // 가장 앞의 레이스가 넉넉하면 이유에는 붙이지 않는다
    expect(say({ why: 'weak', needs: [null, 350] }).reason).toBe(plain.reason);
  });
  it('출주표의 레이스는 확실히 모자랄 때만 알린다', () => {
    const entry: EntryChoice = {
      kind: 'race',
      why: 'entry',
      raceId: '1',
      name: '사츠키상',
      cost: null,
      lowEnergy: null,
      streak: null,
      fansShort: 4500,
    };
    expect(text(entry).reason).toBe('출주표의 레이스에 팬이 모자랄 수 있어요');
    expect(text(entry).help).toContain('나가려면 팬 4,500명이 필요해요');
    expect(text({ ...entry, name: null }).reason).toBe('출주표의 레이스에 팬이 모자랄 수 있어요');
  });
});

it('레이스의 제목에 이름이 나온다. 길면 줄이고, 여럿이면 몇 개 더 있는지 적는다(D379)', () => {
  const title = (names: string[]) => text(race({ why: 'weak', names })).title;
  expect(title(['NHK 마일컵'])).toBe('레이스: NHK 마일컵');
  expect(title(['NHK 마일컵', '나', '다'])).toBe('레이스: NHK 마일컵 외 2개');
  for (const { nameKo } of raceData.items)
    expect(title([nameKo, '나']).length).toBeLessThanOrEqual('레이스: '.length + 14 + 5);
});

it('하면 특훈권이 버려지는 훈련은 이유에 그 사실을 적는다(D370)', () => {
  const say = (x: Partial<TrainingFacts>) => text({ ...training(x), ticket: true });
  const hint = { supportId: 's1', names: ['스킬 가'] };
  expect(say({ hint, failRate: 6 }).reason).toBe('힌트 표시, 실패 6%, 하면 특훈권이 버려져요');
  expect(say({ friendship: true, friends: 2 }).reason).toBe(
    '우정 훈련 2명, 하면 특훈권이 버려져요',
  );
  expect(say({ fill: 12, failRate: null }).reason).toBe('실패율 모름, 하면 특훈권이 버려져요');
  expect(say({ bond: 3, bondMore: true, failRate: 10 }).reason.length).toBeLessThanOrEqual(
    REASON_MAX,
  );
  expect(say({}).help).toContain('한 장만 가질 수 있어');
});

describe('레이스로 특훈권이 버려질 수 있음(D385)', () => {
  const ticket = { ticket: true as const };
  it('레이스의 첫 이유 뒤에 말한다. 14턴: 목표의 팬 수가 모자란 레이스', () => {
    const c = { ...race({ fansLeft: 3752, last: true }), ...ticket };
    expect(text(c).reason).toBe('목표까지 팬 3,752명 모자라요. 특훈권이 버려질 수 있어요');
    expect(text(c).help).toContain('이번 턴뿐');
  });
  it('메인에서 읽은 발전 Pt로 아는 만큼만 말한다', () => {
    const say = (ticket: 'sure' | 'if') => text({ ...race({ fansLeft: 3752 }), ticket });
    expect(say('sure').reason).toBe('목표까지 팬 3,752명 모자라요. 특훈권이 버려져요');
    expect(say('sure').help).toContain('지금 것이 사라져요');
    expect(say('if').reason).toBe('목표까지 팬 3,752명 모자라요. 특훈권이 있으면 버려져요');
    expect(say('if').help).toContain('이미 있으면');
  });
  it('첫 문장이 길면 같은 뜻의 짧은 말로 바꾼다', () => {
    const say = (x: Partial<RaceChoice>) =>
      text({ ...race(x), ...ticket, gimmick: LONG.repeat(2) }).reason;
    expect(say({ why: 'recover', recover: 25 })).toBe(
      '평가회가 체력을 채워 줘요. 특훈권이 버려질 수 있어요',
    );
    expect(say({ why: 'gimmick' })).toBe('공략이 권하는 때예요. 특훈권이 버려질 수 있어요');
  });
  it('어느 이유든 특훈권을 말하고 40자를 넘지 않는다', () => {
    const cases: Partial<RaceChoice>[] = [
      ...(['goal', 'first', 'weak', 'points', 'light'] as const).map((why) => ({ why })),
      { why: 'fans', milestone: { turn: 51, fans: 60_000 } },
      { why: 'fans', milestone: { turn: 72, fans: 240_000 } },
      { fansLeft: 1_234_567, needs: [20_000] },
    ];
    const entry: EntryChoice = {
      kind: 'race',
      why: 'entry',
      raceId: '1',
      name: '사츠키상',
      cost: null,
      lowEnergy: null,
      streak: null,
    };
    const all: TurnChoice[] = [
      ...cases.map((x) => ({ ...race(x), ...ticket, gimmick: LONG.repeat(2) })),
      { ...entry, ...ticket },
      { ...entry, ...ticket, fansShort: 4500 },
    ];
    for (const c of all) {
      const { reason } = text(c);
      expect(reason).toMatch(/.+\. 특훈권이 버려질 수 있어요$/);
      expect(reason.length, reason).toBeLessThanOrEqual(REASON_MAX);
    }
  });
});

describe('데뷔 전의 우정과 섬 특훈', () => {
  it('섬 특훈은 다음 턴에 써도 되는 훈련. 실패율이 있으면 함께 적는다', () => {
    const say = (x: Partial<TrainingFacts>) => text(training(x, { later: true } as never)).reason;
    expect(say({ bond: 3 })).toBe('우정 쌓을 서포트 3명. 섬 특훈은 다음 턴에 써도 돼요');
    const long = say({ bond: 3, bondMore: true, failRate: 10 });
    expect(long).toBe('우정 쌓을 서포트 3명, 실패 10%. 섬 특훈은 다음 턴에 써도 돼요');
    expect(long.length).toBeLessThanOrEqual(REASON_MAX);
  });
  it('훈련하면 버려지는 섬 특훈은 우정이 오르는 것도 말한다', () => {
    const c = { kind: 'special', why: 'expiring', friends: 0, hint: false } as const;
    expect(text({ ...c, builds: true }).reason).toBe('서포트의 우정이 오르고 특훈권도 안 버려져요');
    expect(text(c).reason).toContain('다음 특훈권이 곧 나와요');
  });
});

describe('T28의 까닭: ⓘ와 길이', () => {
  it('외출의 특기율은 아는 때만 수를 적는다', () => {
    const say = (specialty: number | true) =>
      text({ kind: 'outing', why: 'energy', energy: 42, specialty }).help;
    expect(say(true)).toContain('서포트의 특기율이 올라');
    expect(say(120)).toContain('서포트의 특기율이 120 올라');
  });
  it('특훈권이 버려지고 상승량으로 앞선 훈련도 40자를 넘지 않는다', () => {
    const over = { stat: 'stamina', by: 201 } as const;
    for (const ticket of [true, 'race'] as const)
      for (const x of [
        { failRate: 10 },
        { failRate: null, friendship: true, friends: 1 },
        { failRate: 10, bond: 3, bondMore: true },
        { failRate: 10, plan: 11 },
      ]) {
        const { reason, help } = text({ ...training(x, { over }), ticket });
        expect(reason.length, reason).toBeLessThanOrEqual(REASON_MAX);
        expect(help).toContain(ticket === 'race' ? '목표 레이스' : '훈련하면');
      }
  });
});
