/** 추천·대안의 이유(TRN-13 4단계): 40자 안, 화면에서 읽은 값 */
import { describe, expect, it } from 'vitest';
import type { TrainingFacts, TurnChoice } from '@uma/domain/training-advice';
import { TRAINING_POINTS } from '@uma/domain/training-advice';
import { choiceText, REASON_MAX } from './choice-text.ts';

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
  failRate: 0,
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
    [{ kind: 'outing', mood: 'bad' }, '외출', '의욕이 저조예요. 외출하면 의욕이 오를 수 있어요'],
    [
      {
        kind: 'race',
        last: false,
        fansLeft: 3752,
        terrain: 'turf',
        distance: 'mile',
        names: ['a'],
      },
      '레이스',
      '목표까지 팬 3,752명 모자라요. 잔디·마일 적성이 맞아요',
    ],
    [
      {
        kind: 'race',
        last: true,
        fansLeft: null,
        terrain: 'turf',
        distance: 'mile',
        names: ['a'],
      },
      '레이스',
      '목표의 팬 수가 모자라요. 맞는 레이스는 이번 턴뿐이에요',
    ],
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
  it('다섯을 다 눌러 보지 않았으면 몇 개 중인지 적는다', () => {
    expect(text(training({}, { seen: 3 })).scope).toBe('눌러 본 3개 중');
    expect(text(training({}))).not.toHaveProperty('scope');
  });
});
