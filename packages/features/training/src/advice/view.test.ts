import { describe, expect, it } from 'vitest';
import type { Advice } from '@uma/domain/training-advice';
import { adviceView } from './view.ts';

const view = (a: Advice) => {
  const v = adviceView(a, (id) => (id === 's1' ? '키타산 블랙' : undefined));
  return [v.title, v.reason];
};

describe('알림 문구', () => {
  it.each<[Advice, string[]]>([
    [
      {
        kind: 'stat-gap',
        first: { stat: 'wit', value: 1200, target: 1300, gap: 100, coming: 0 },
        second: null,
      },
      ['지능이 가장 모자람', '100 남음'],
    ],
    [
      { kind: 'buy-skills', skillPt: 1340, names: ['달려 내려가기', '충동'], ending: false },
      ['스킬 구입 확인', '1,340 Pt로 달려 내려가기 외 1개'],
    ],
    [{ kind: 'key-events', supportId: 's1', names: ['충동'] }, ['키타산 블랙 이벤트 남음', '충동']],
    [
      { kind: 'key-events', supportId: 'x', names: ['충동'] },
      ['알 수 없는 카드 이벤트 남음', '충동'],
    ],
    ...(
      [
        ['short', '눌러 본 훈련으로는 남은 턴 안에 건설 계획을 채우기 어려움'],
        ['exact', '남은 턴을 모두 훈련해야 건설 계획을 채움'],
        ['ticket', '첫 섬 특훈권까지만 해도 남은 턴을 모두 훈련해야 함'],
      ] as const
    ).map(([pace, reason]): [Advice, string[]] => [
      { kind: 'island-plan', evalTurns: 2, fills: [], pace },
      ['평가회까지 2턴', reason],
    ]),
  ])('%o', (a, want) => expect(view(a)).toEqual(want));
});
