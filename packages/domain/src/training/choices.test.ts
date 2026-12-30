import { describe, expect, it } from 'vitest';
import type { IndexedEvent } from './catalog.ts';
import { choiceLabels, choiceOnScreen } from './choices.ts';

const event = (labels: (string | null)[], kind = 'support') =>
  ({
    owner: { kind },
    event: { choices: labels.map((label, index) => ({ index, label, kind: 'choice' })) },
  }) as unknown as IndexedEvent;
const read = (...choices: string[]) => ({ choices, sure: true });
const A = '함께 달려 보자';
const B = '오늘은 푹 쉬자';

describe('자료의 선택지가 화면 위에서 몇 번째인지(T26)', () => {
  it('글자가 맞는 곳이다. 순서가 다르거나 몇 개만 보여도 따라간다', () => {
    expect(choiceOnScreen(event([A, B]), read(A, B), 1)).toBe(1);
    expect(choiceOnScreen(event([A, B]), read(B, A), 1)).toBe(0);
    expect(choiceOnScreen(event([A, B]), read(B), 1)).toBe(0);
    expect(choiceOnScreen(event([A, B]), read(A, '오늘은 푹 쉬지'), 1)).toBe(1);
  });

  it('글자로 확인하지 못하면 모른다', () => {
    expect(choiceOnScreen(event([A, B]), read(A, '전혀 다른 문구'), 1)).toBeNull();
    expect(choiceOnScreen(event([A, B]), read(A), 1)).toBeNull();
    // 추천한 줄을 못 읽었는데 비슷한 다른 선택지가 있다
    const alike = event(['파워 트레이닝을 가장 많이 진행', '근성 트레이닝을 가장 많이 진행']);
    expect(choiceOnScreen(alike, read('파워 트레이닝을 가장 많이 진행', '||'), 1)).toBeNull();
    expect(choiceOnScreen(event([A, A]), read(A, A), 1)).toBeNull();
  });

  it('화면의 순서가 자료와 다른 공통 이벤트에서도 보일 문구가 바뀌지 않는다', () => {
    expect(choiceLabels(event([A, B], 'common'), read(B, A))).toEqual([A, B]);
  });

  it('합숙 때의 문구를 괄호에 적은 자료는 화면에 나온 쪽을 보인다(D401)', () => {
    const e = event(
      [
        '오늘은 이만 쉴까 (여름 합숙 중 : 푹 쉬게 한다.)',
        '다음부터 조심하자 (여름 합숙 중 : 격려하며 훈련시킨다.)',
      ],
      'common',
    );
    const camp = read('폭 쉬게 한다', '격려하며 훈련시킨다');
    expect(choiceLabels(e, camp)).toEqual(['푹 쉬게 한다.', '격려하며 훈련시킨다.']);
    expect(choiceOnScreen(e, camp, 1)).toBe(1);
    const usual = read('오늘은 이만 쉴까', '다음부터 조심하자');
    expect(choiceLabels(e, usual)).toEqual(['오늘은 이만 쉴까', '다음부터 조심하자']);
  });

  it('공통 이벤트나 문구가 없는 자료는 확실하고 모두 읽었을 때만 순서를 믿는다', () => {
    const other = read('트레이닝을 하자', '맛있는 걸 먹자');
    expect(choiceOnScreen(event([A, B], 'common'), other, 1)).toBe(1);
    expect(choiceOnScreen(event([null, null]), other, 0)).toBe(0);
    expect(choiceOnScreen(event([A, B], 'common'), { ...other, sure: false }, 1)).toBeNull();
    expect(choiceOnScreen(event([A, B], 'common'), read('트레이닝을 하자'), 0)).toBeNull();
    expect(choiceOnScreen(event([null, null]), read('트레이닝을 하자', '||'), 0)).toBeNull();
  });
});
