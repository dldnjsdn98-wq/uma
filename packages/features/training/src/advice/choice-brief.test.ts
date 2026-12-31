/** 버블 옆 한 줄의 짧은 까닭(D394). 추천은 APK 152 점검의 턴에 나온 것이다 */
import { describe, expect, it } from 'vitest';
import type { TrainingFacts, TurnChoice } from '@uma/domain/training-advice';
import { choiceBrief } from './choice-brief.ts';
import { choiceText } from './choice-text.ts';
import { placeAdvice } from './on-screen.ts';

const line = (name: string, c: TurnChoice) =>
  placeAdvice({ label: '추천', name, why: choiceBrief(c), id: c.kind, target: null }, null).line!
    .text;
const facts: TrainingFacts = {
  stat: 'wit',
  plan: null,
  friendship: false,
  friends: null,
  bond: 0,
  bondMore: false,
  hint: null,
  fill: null,
  fills: {},
  skillPt: 5,
  needPt: null,
  failRate: 0,
  safeFail: 10,
  shown: { friends: 0, bond: 0, mark: false, gain: 10 },
  unknown: [],
};
const training = (x: Partial<TrainingFacts>, ticket?: true): TurnChoice => ({
  kind: 'training',
  facts: { ...facts, ...x },
  seen: 1,
  fillsMost: null,
  onlySafe: false,
  best: false,
  ...(ticket ? { ticket } : {}),
});
const entry = {
  kind: 'race',
  why: 'entry',
  raceId: '1',
  name: '',
  cost: null,
  lowEnergy: null,
  streak: null,
} as const;

describe('한 줄의 까닭', () => {
  it.each<[string, TurnChoice, string]>([
    ['휴식', { kind: 'rest', why: 'energy', energy: 35, minFail: null }, '추천: 휴식, 체력 35%'],
    ['외출', { kind: 'outing', why: 'low', mood: 'bad' }, '추천: 외출, 의욕 저조'],
    [
      '섬 특훈',
      { kind: 'special', why: 'opens', friends: 0, hint: false },
      '추천: 섬 특훈, 우정 훈련이 열려요',
    ],
    ['양호실', { kind: 'infirmary', why: 'lit' }, '추천: 양호실, 상태 이상'],
    [
      '섬 특훈',
      { kind: 'special', why: 'expiring', friends: 1, hint: false },
      '추천: 섬 특훈, 곧 버려져요',
    ],
    [
      '섬 특훈',
      { kind: 'special', why: 'final', friends: 0, hint: false },
      '추천: 섬 특훈, 마지막 기회예요',
    ],
    [
      '파워',
      { ...training({}), over: { stat: 'speed', by: 77 } } as TurnChoice,
      '추천: 파워, 스탯 +77',
    ],
    ['레이스 사츠키상', entry, '추천: 레이스 사츠키상, 출주표'],
    ['레이스 사츠키상', { ...entry, fansShort: 5000 }, '추천: 레이스 사츠키상, 팬 부족 주의'],
    ['레이스 사츠키상', { ...entry, ticket: true }, '추천: 레이스 사츠키상, 특훈권 주의, 출주표'],
    ['지능', training({ bond: 2 }), '추천: 지능, 우정 쌓기 2명'],
    // 실패율은 자리가 모자라도 남게 앞에 둔다
    ['지능', training({ bond: 2, failRate: 6 }), '추천: 지능, 실패 6%, 우정 쌓기 2명'],
    ['지능', training({ bond: 2, failRate: 6 }, true), '추천: 지능, 실패 6%, 특훈권 잃어요'],
    // 데뷔 전: 섬 특훈은 다음 턴에 해도 되는 훈련과, 우정도 올리는 섬 특훈
    [
      '스피드',
      { ...training({ bond: 3 }), later: true },
      '추천: 스피드, 우정 쌓기 3명, 특훈은 다음에',
    ],
    [
      '섬 특훈',
      { kind: 'special', why: 'expiring', friends: 0, hint: false, builds: true },
      '추천: 섬 특훈, 우정도 올라요, 곧 버려져요',
    ],
    [
      '근성 눌러 보기',
      { kind: 'press', why: 'hint', stats: ['guts'], names: ['a'] },
      '추천: 근성 눌러 보기, 힌트 표시',
    ],
  ])('%s', (name, c, want) => expect(line(name, c)).toBe(want));

  it('자리가 없으면 까닭부터 뺀다. 이름은 그대로다', () => {
    const name = '레이스 도쿄 하이재킹 컵 결승 외 2개';
    expect(line(name, entry)).toBe(`추천: ${name}`);
  });
});

describe('둘째 줄(D403): 카드의 이유 그대로. 한 줄이 이미 말한 것뿐이면 없다', () => {
  const detail = (name: string, c: TurnChoice) => {
    const { reason } = choiceText(c, () => undefined);
    const shown = { label: '추천', name, why: choiceBrief(c), reason, id: c.kind, target: null };
    return placeAdvice(shown, null).line!.detail;
  };
  const race: TurnChoice = {
    kind: 'race',
    why: 'goal',
    last: false,
    fansLeft: 3752,
    milestone: null,
    cost: null,
    streakRisk: false,
    terrain: 'turf',
    distance: 'mile',
    names: ['신잔 기념'],
  };
  it.each<[string, TurnChoice, string | undefined]>([
    [
      '휴식',
      { kind: 'rest', why: 'energy', energy: 35, minFail: null },
      '체력 35%예요. 50 이하면 훈련이 실패할 수 있어요',
    ],
    [
      '휴식',
      { kind: 'rest', why: 'energy', energy: 35, minFail: 12 },
      '체력 35%, 눌러 본 훈련은 실패율이 12%부터예요',
    ],
    [
      '외출',
      { kind: 'outing', why: 'low', mood: 'bad' },
      '의욕이 저조예요. 외출하면 의욕이 오를 수 있어요',
    ],
    ['레이스 신잔 기념', race, '목표까지 팬 3,752명 모자라요. 잔디·마일 적성이 맞아요'],
    ['레이스 신잔 기념', { ...entry, name: '신잔 기념' }, undefined],
    [
      '섬 특훈',
      { kind: 'special', why: 'expiring', friends: 1, hint: false },
      '다음 특훈권이 곧 나와요. 그 전에 쓰지 않으면 버려져요',
    ],
    [
      '섬 특훈',
      { kind: 'special', why: 'friendship', friends: 3, hint: false },
      '우정 훈련 3명이에요. 섬 특훈은 우정이 많을수록 좋아요',
    ],
    [
      '근성 눌러 보기',
      { kind: 'press', why: 'friendship', stats: ['guts'], names: [] },
      '무지개 테두리가 떴어요. 눌러서 상승량을 확인해 보세요',
    ],
    [
      '지능',
      training({ bond: 2, failRate: 6 }),
      '우정 쌓을 서포트 2명, 실패 6%, 클래식 6월까지 쌓아 두면 좋아요',
    ],
    [
      '지능',
      training({ friendship: true, friends: 2 }),
      '우정 훈련 2명, 스탯이 평소보다 더 올라요',
    ],
  ])('%s: %o', (name, c, want) => expect(detail(name, c)).toBe(want));
});
