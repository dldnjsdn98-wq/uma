/** AI의 답 확인(TRN-17): 앱이 준 번호와 보낸 숫자만 받는다 */
import { describe, expect, it } from 'vitest';
import type { TurnAction } from '../training-advice/index.ts';
import { readAnswer, REASON_LIMIT } from './index.ts';

const actions: TurnAction[] = [
  { kind: 'training', stat: 'speed', pressed: true },
  { kind: 'rest' },
  { kind: 'outing', refill: false },
];
const facts = [
  '체력: 80%, 스탯: 스피드 600, 목표: 팬 수가 3752명 모자람',
  '스피드: 상승 스피드 30, 실패율 3%, 우정 훈련 2명',
  '레이스 오카상(G1, 잔디 1600m)',
].join('\n');
const read = (json: unknown) => readAnswer(json, { actions, facts });
const reason = (text: unknown) => read({ pick: 1, alt: 0, reason: text })?.reason;

describe('번호', () => {
  it('목록에 있는 번호만 받는다', () => {
    expect(read({ pick: 1, alt: 2, reason: '우정 훈련이에요' })).toEqual({
      pick: actions[0],
      alt: actions[1],
      reason: '우정 훈련이에요',
    });
    for (const pick of [0, 4, -1, 1.5, '1', null, undefined, NaN, [1], true])
      expect(read({ pick, alt: 0, reason: '' })).toBeNull();
    for (const x of [null, undefined, 'x', 1, [], {}]) expect(read(x)).toBeNull();
  });
  it('대안의 번호가 이상하거나 추천과 같으면 대안만 버린다', () => {
    for (const alt of [0, 1, 9, '2', null, undefined])
      expect(read({ pick: 1, alt, reason: '좋아요' })).toMatchObject({
        alt: null,
        reason: '좋아요',
      });
  });
});

describe('이유', () => {
  it('40자를 넘거나 비었거나 한 줄이 아니면 버린다', () => {
    expect(reason('가'.repeat(REASON_LIMIT))).toHaveLength(REASON_LIMIT);
    expect(reason(` ${'가'.repeat(REASON_LIMIT)} `)).toHaveLength(REASON_LIMIT);
    for (const x of [
      '가'.repeat(REASON_LIMIT + 1),
      '',
      '  ',
      null,
      3,
      '첫 줄\n둘째 줄',
      '숨은\u200b글자',
      '방향\u202e글자',
    ])
      expect(reason(x)).toBeNull();
  });
  it('보낸 값에 있는 숫자만 쓸 수 있다', () => {
    for (const x of [
      '우정 훈련 2명이고 스피드가 30 올라요',
      '실패율 3%라 안전해요',
      '체력이 80이라 넉넉해요',
      '스피드가 30만큼 올라요',
      '팬이 3,752명 모자라요',
      'G1 레이스라 팬을 많이 모아요',
    ])
      expect(reason(x)).toBe(x);
    for (const x of [
      '우정 훈련 4명이에요',
      '스피드가 630이 돼요',
      '실패율 30%예요', // 30은 상승량으로 보냈지 퍼센트가 아니다
      '실패율이 3.5%예요',
      '팬을 3만 명 모아요',
      '팬이 30만 명이에요',
      'G2 레이스라 좋아요',
      'Lv30 힌트예요',
      '우정 훈련 ４명이에요',
      '우정 훈련 ④명이에요',
      '우정 훈련 ٤명이에요',
    ])
      expect(reason(x)).toBeNull();
  });
  it('확률·점수·승률을 말하거나 주소·꾸밈 글자가 있으면 버린다', () => {
    for (const x of [
      '성공할 확률이 높아요',
      '이길 가능성이 커요',
      '승률이 올라요',
      '성공률이 좋아요',
      '점수가 가장 높아요',
      '80점짜리 훈련이에요',
      '3퍼센트만 실패해요',
      '**스피드**가 좋아요',
      '<b>좋아요</b>',
      'https://a.b 참고하세요',
    ])
      expect(reason(x)).toBeNull();
    // 이유를 버려도 고른 행동은 남는다
    expect(read({ pick: 2, alt: 0, reason: '승률이 올라요' })).toEqual({
      pick: actions[1],
      alt: null,
      reason: null,
    });
  });
});
