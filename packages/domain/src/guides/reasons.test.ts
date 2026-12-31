import { describe, expect, it } from 'vitest';
import type { CourseAnalysis, SkillValuation, Span } from '@uma/schema/goal';
import { REASON_MAX, skillConflict, skillReason } from './reasons.ts';

/** 2000m, 종반 1333m부터, 최종 직선 1600m부터 */
const course = {
  distance: 2000,
  phases: [
    { id: 0, start: 0, end: 333 },
    { id: 1, start: 333, end: 1333 },
    { id: 2, start: 1333, end: 1667 },
    { id: 3, start: 1667, end: 2000 },
  ],
  lastStraight: { start: 1600, end: 2000 },
} as unknown as CourseAnalysis;
const span = (start: number, end: number): Span => ({ start, end });
const skill = (over: Partial<SkillValuation>): SkillValuation => ({
  skillId: '1',
  judgement: { verdict: 'ok', reason: '', matches: 0, unknownKeys: [] },
  suitable: true,
  category: 'speed',
  lateAccel: false,
  recoveryPct: 0,
  value: 1,
  source: '',
  confidence: 'estimated',
  weight: 1,
  score: 1,
  grade: 'core',
  obtainable: true,
  rank: 1,
  zones: [span(0, 2000)],
  reasons: [],
  ...over,
});
const reason = (over: Partial<SkillValuation>, rank: number | null = null) =>
  skillReason({ rank, valuation: skill(over), course });

describe('스킬 이유(GDE-05)', () => {
  it('순위가 있으면 순위와 짧은 이유, 없으면 구간(m)까지 말한다', () => {
    const accel = { category: 'acceleration', zones: [span(1340, 1500)] } as const;
    expect(reason(accel, 3)).toBe('공략 3위예요. 이 코스 종반에 발동하는 가속 스킬이에요');
    expect(reason(accel)).toBe('이 코스 종반(1340~1500m)에 발동하는 가속 스킬이에요');
  });

  it('발동 자리: 최종 직선, 두 구간에 걸침, 여러 곳. 코스 전체면 자리를 말하지 않는다', () => {
    expect(reason({ zones: [span(1700, 1900)] })).toContain('최종 직선(1700~1900m)에');
    expect(reason({ zones: [span(1000, 1100), span(1400, 1450)] })).toBe(
      '이 코스 중반과 종반에 발동하는 속도 스킬이에요',
    );
    expect(reason({ zones: [span(100, 200), span(500, 600), span(1400, 1500)] })).toBe(
      '이 코스 여러 곳에서 발동하는 속도 스킬이에요',
    );
    expect(reason({})).toBe('속도 스킬이에요');
    expect(reason({ category: 'stat' })).toBe('스탯을 올리는 스킬이에요');
  });

  it('가속도 함께 주는 속도 스킬은 둘 다 말한다', () => {
    expect(reason({ lateAccel: true, zones: [span(1340, 1700)] }, 1)).toBe(
      '공략 1위예요. 이 코스 종반에 발동하는 속도와 가속 스킬이에요',
    );
  });

  it('회복은 온존 판정과의 앞뒤와 회복량을 말한다', () => {
    const heal = (recoveryTiming: SkillValuation['recoveryTiming']) =>
      reason({ category: 'recovery', recoveryPct: 5.5, recoveryTiming });
    expect(heal('before')).toBe('지구력 온존 판정 전에 HP를 5.5% 회복해요');
    expect(heal('inside')).toBe('지구력 온존 판정 중에 HP를 5.5% 회복할 수 있어요');
    expect(heal('after')).toBe('지구력 온존 판정 뒤에 HP를 5.5% 회복해요');
  });

  it('주자의 고유·진화를 켜는 스킬은 그 이유를 먼저 말한다', () => {
    const trigger = {
      category: 'other',
      reasons: [{ code: 'runner-trigger', skillIds: ['9'], kinds: ['unique', 'evolution'] }],
    } as const;
    expect(reason(trigger, 2)).toBe(
      '공략 2위예요. 이 주자의 고유와 진화 스킬이 발동하려면 필요해요',
    );
  });

  it('근거가 없으면 비우고, 계산이 없으면 순위만 말한다', () => {
    expect(reason({ category: 'other' })).toBeNull();
    expect(skillReason({ rank: null })).toBeNull();
    expect(skillReason({ rank: 7 })).toBe('공략 7위예요');
  });

  it('앱 판정과 어긋나면 효과를 이유로 말하지 않는다', () => {
    const judgement = (verdict: 'banned' | 'ng') => ({
      judgement: { verdict, reason: '', matches: 0, unknownKeys: [] },
    });
    expect(skillConflict(skill(judgement('banned')))).toBe('banned');
    expect(skillConflict(skill(judgement('ng')))).toBe('mismatch');
    expect(skillConflict(skill({ zones: [] }))).toBe('no-zone');
    expect(skillConflict(skill({}))).toBeNull();
    expect(reason(judgement('ng'), 4)).toBe('공략 4위예요');
    expect(reason({ zones: [] })).toBeNull();
  });

  it('어떤 조합도 40자를 넘지 않는다', () => {
    const zones = [[span(1340, 1500)], [span(1000, 1100), span(1400, 1450)], [span(0, 2000)]];
    for (const category of [
      'speed',
      'acceleration',
      'recovery',
      'position',
      'stat',
      'debuff',
    ] as const)
      for (const z of zones)
        for (const recoveryTiming of ['before', 'inside', 'after', null] as const)
          for (const rank of [null, 1, 99, 100]) {
            const line = reason({ category, zones: z, recoveryTiming, recoveryPct: 12.5 }, rank);
            expect(line!.length, line!).toBeLessThanOrEqual(REASON_MAX);
          }
  });
});
