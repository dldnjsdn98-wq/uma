import { describe, expect, it } from 'vitest';
import type { Advice } from '@uma/domain/training-advice';
import type { SupportSkillBonus } from '@uma/schema/data';
import { REASON_MAX } from './choice-text.ts';
import { adviceView } from './view.ts';

const name = (id: string) => (id === 's1' ? '키타산 블랙' : undefined);
const view = (a: Advice) => {
  const v = adviceView(a, { full: name, short: name });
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
      ['지능이 가장 모자라요', '100 남았어요'],
    ],
    [
      { kind: 'buy-skills', skillPt: 1340, names: ['달려 내려가기', '충동'], ending: false },
      ['스킬 구입 확인', '1,340 Pt로 달려 내려가기 외 1개'],
    ],
    [
      { kind: 'key-events', supportId: 's1', names: ['충동'] },
      ['키타산 블랙 이벤트가 남았어요', '충동'],
    ],
    [
      { kind: 'key-events', supportId: 'x', names: ['충동'] },
      ['알 수 없는 카드 이벤트가 남았어요', '충동'],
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

describe('배운 스킬의 수만큼 강해지는 카드(사용자 요청 2026-12-29)', () => {
  const wit: SupportSkillBonus = {
    supportId: 's1',
    skill: 'speed',
    maxSkills: 3,
    unlockLevel: 30,
    bonus: { kind: 'wit', perSkill: 1, max: 3 },
  };
  type Buy = Extract<Advice, { kind: 'buy-skills' }>;
  const buy = (x: Partial<Buy>): Buy => ({
    kind: 'buy-skills',
    skillPt: 1340,
    names: ['충동', '달려 내려가기'],
    ending: false,
    bonusCards: [wit],
    ...x,
  });
  const early = (learned: { count: number; more: boolean } | null, card = wit) =>
    view(buy({ early: { card, names: ['달려 내려가기'], learned } }));

  it('먼저 배울 스킬과 카드의 효과를 말한다', () => {
    expect(early({ count: 1, more: false })).toEqual([
      '먼저 배우기: 달려 내려가기',
      '속도 스킬이에요. 키타산 블랙의 지능 보너스 +1 (1/3)',
    ]);
    expect(early({ count: 1, more: true })[1]).toMatch(/ \(1개 이상\)$/);
    // 모르거나 '0개 이상'이면 수를 적지 않는다
    expect(early({ count: 0, more: true })[1]).toMatch(/\+1$/);
    expect(early(null)[1]).toMatch(/\+1$/);
    const training = { kind: 'training', perSkill: 5, max: 15 } as const;
    expect(early(null, { ...wit, bonus: training })[1]).toBe(
      '속도 스킬이에요. 키타산 블랙의 훈련 효과 +5%',
    );
  });
  it('가장 긴 이유도 40자를 넘지 않는다', () => {
    const long: SupportSkillBonus = {
      ...wit,
      supportId: 'x',
      skill: 'recovery',
      bonus: { kind: 'stamina', perSkill: 1, max: 3 },
    };
    const reason = early({ count: 1, more: true }, long)[1]!;
    expect(reason.replace('알 수 없는 카드', '가'.repeat(9)).length).toBeLessThanOrEqual(
      REASON_MAX,
    );
  });
  it('먼저 배울 것이 없으면 카드의 효과는 도움말에만', () => {
    const v = adviceView(buy({}), { full: name, short: name });
    expect(v.title).toBe('스킬 구입 확인');
    expect(v.help).toContain('키타산 블랙: 배운 속도 스킬 3개까지');
  });
});
