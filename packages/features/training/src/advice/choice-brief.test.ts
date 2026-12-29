/** 버블 옆 한 줄의 짧은 까닭(D394). 추천은 APK 152 점검의 턴에 나온 것이다 */
import { describe, expect, it } from 'vitest';
import type { TrainingFacts, TurnChoice } from '@uma/domain/training-advice';
import { choiceBrief } from './choice-brief.ts';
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
      { kind: 'special', why: 'expiring', friends: 1, hint: false },
      '추천: 섬 특훈, 곧 버려져요',
    ],
    ['레이스 사츠키상', entry, '추천: 레이스 사츠키상, 출주표'],
    ['레이스 사츠키상', { ...entry, ticket: true }, '추천: 레이스 사츠키상, 특훈권 주의, 출주표'],
    ['지능', training({ bond: 2 }), '추천: 지능, 우정 쌓기 2명'],
    // 실패율은 자리가 모자라도 남게 앞에 둔다
    ['지능', training({ bond: 2, failRate: 6 }), '추천: 지능, 실패 6%, 우정 쌓기 2명'],
    ['지능', training({ bond: 2, failRate: 6 }, true), '추천: 지능, 실패 6%, 특훈권 잃음'],
    // 데뷔 전에 특훈권을 버리면서 우정을 쌓는 훈련
    ['스태미나', training({ bond: 3 }, true), '추천: 스태미나, 특훈권 잃음, 우정 쌓기 3명'],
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
