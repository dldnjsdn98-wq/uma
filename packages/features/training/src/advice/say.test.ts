/** 버블의 문장(T30). 게임 위 한 줄이 쓰는 이름은 그대로다 */
import { describe, expect, it } from 'vitest';
import type { TrainingFacts, TurnChoice } from '@uma/domain/training-advice';
import { choiceText } from './choice-text.ts';
import { sayChoice } from './say.ts';

const training = (facts: object, more: object = {}) =>
  ({
    kind: 'training',
    facts: { stat: 'speed', failRate: 0, safeFail: 10, fill: 20, ...facts } as TrainingFacts,
    seen: 5,
    fillsMost: null,
    onlySafe: false,
    best: false,
    ...more,
  }) as TurnChoice;
const race = (names: string[]) =>
  ({
    kind: 'race',
    why: 'fans',
    names,
    terrain: 'turf',
    distance: 'mile',
  }) as unknown as TurnChoice;
const press = (why: string, ...stats: string[]) =>
  ({ kind: 'press', why, stats, names: [] }) as unknown as TurnChoice;

describe('추천의 문장', () => {
  it.each([
    [training({}), '스피드 훈련이 좋아요', '스피드 훈련도 괜찮아요'],
    [{ kind: 'rest', why: 'energy', energy: 40 }, '휴식이 좋아요', '휴식도 괜찮아요'],
    [{ kind: 'outing', why: 'low', mood: 'bad' }, '외출이 좋아요', '외출도 괜찮아요'],
    [{ kind: 'special', why: 'camp' }, '섬 특훈이 좋아요', '섬 특훈도 괜찮아요'],
    [race([]), '레이스가 좋아요', '레이스도 괜찮아요'],
    [race(['재팬컵']), '재팬컵 레이스가 좋아요', '재팬컵 레이스도 괜찮아요'],
    [
      race(['재팬컵', '엘리자베스 여왕배']),
      '재팬컵 외 1개 레이스가 좋아요',
      '재팬컵 외 1개 레이스도 괜찮아요',
    ],
    [
      { kind: 'race', why: 'entry', name: '일본 더비' },
      '일본 더비 레이스가 좋아요',
      '일본 더비 레이스도 괜찮아요',
    ],
    [
      press('friendship', 'speed', 'wit'),
      '스피드, 지능 훈련을 눌러 보세요',
      '스피드, 지능 훈련도 눌러 보세요',
    ],
    [press('reread', 'wit'), '지능 훈련을 다시 눌러 보세요', '지능 훈련도 다시 눌러 보세요'],
  ] as [TurnChoice, string, string][])('%#: %s', (c, pick, alt) => {
    expect(sayChoice(c, 'pick').title).toBe(pick);
    expect(sayChoice(c, 'alt').title).toBe(alt);
  });

  it('실패율이 높거나 모르는 대안은 괜찮다고 하지 않는다', () => {
    for (const failRate of [11, null])
      expect(sayChoice(training({ failRate }), 'alt').title).toBe('스피드 훈련도 할 수 있어요');
    expect(sayChoice(training({ failRate: 10 }), 'alt').title).toBe('스피드 훈련도 괜찮아요');
  });

  it('다 눌러 보지 않았으면 몇 개 가운데 골랐는지, 더 눌러 볼 훈련이 무엇인지 말한다', () => {
    expect(sayChoice(training({}), 'pick')).toEqual({ title: '스피드 훈련이 좋아요' });
    expect(sayChoice(training({}, { seen: 3, more: 'wit' }), 'pick')).toMatchObject({
      seen: '눌러 본 훈련 3개 중에서 골랐어요',
      more: '지능도 눌러 보세요',
    });
    expect(sayChoice(training({}, { seen: 1 }), 'pick').seen).toBe('훈련을 하나만 눌러 봤어요');
  });

  it('게임 위 한 줄과 앱 화면이 쓰는 이름은 바뀌지 않는다', () => {
    const names = [training({}), race(['재팬컵']), press('friendship', 'wit')];
    expect(names.map((c) => choiceText(c, () => undefined).title)).toEqual([
      '스피드',
      '레이스: 재팬컵',
      '지능 눌러 보기',
    ]);
  });
});
