import { describe, expect, it } from 'vitest';
import {
  bonusSkillKinds,
  countBonusSkills,
  effectAt,
  effectAtLevel,
  levelOf,
  peerMaxima,
  performanceScores,
  relativePerformance,
  stepOf,
  type PerfCard,
} from './index.ts';

const TABLE = [
  { rarity: 3, label: 'SSR' as const, levels: [30, 35, 40, 45, 50] },
  { rarity: 2, label: 'SR' as const, levels: [25, 30, 35, 40, 45] },
  { rarity: 1, label: 'R' as const, levels: [20, 25, 30, 35, 40] },
];

const values = (v: number) => [v * 0.2, v * 0.4, v * 0.6, v * 0.8, v];
function card(id: string, scale: number, over: Partial<PerfCard['values']> = {}): PerfCard {
  return {
    id,
    rarity: 3,
    type: 'speed',
    levels: [30, 35, 40, 45, 50],
    values: {
      hintLevel: values(4 * scale),
      hintRate: values(100 * scale),
      skillPt: values(2 * scale),
      initialPt: values(60 * scale),
      race: values(15 * scale),
      training: values(20 * scale),
      friendship: values(40 * scale),
      motivation: values(100 * scale),
      specialty: values(120 * scale),
      bond: values(40 * scale),
      ...over,
    },
  };
}

describe('돌파·레벨', () => {
  it('R·SR은 항상 풀돌, SSR 미입력은 0돌, 풀돌 기준이면 4', () => {
    expect(stepOf(1, 0)).toBe(4);
    expect(stepOf(2, null)).toBe(4);
    expect(stepOf(3, null)).toBe(0);
    expect(stepOf(3, 2)).toBe(2);
    expect(stepOf(3, 1, 'max')).toBe(4);
  });
  it('레벨은 limit-break 표에서 읽는다', () => {
    expect(levelOf(TABLE, 3, 2)).toBe(40);
    expect(levelOf(TABLE, 3, null)).toBe(30);
    expect(levelOf(TABLE, 2, 0)).toBe(45);
    expect(levelOf(TABLE, 3, 0, 'max')).toBe(50);
    expect(levelOf(TABLE, 9, 0)).toBeUndefined();
  });
  it('effectAt은 돌파 단계 값, effectAtLevel은 돌파 상한 레벨만', () => {
    const c = card('1', 1);
    expect(effectAt(c, 'training', 4)).toBe(20);
    expect(effectAt(c, 'training', 2)).toBeCloseTo(12);
    expect(effectAtLevel(c, 'training', 45)).toBeCloseTo(16);
    expect(effectAtLevel(c, 'training', 47)).toBeNull();
  });
});

describe('상대 성능', () => {
  const best = card('a', 1);
  const half = card('b', 0.5);
  const maxima = peerMaxima([best, half]);

  it('풀돌 최댓값 대비 비율의 평균', () => {
    expect(performanceScores(best, 4, maxima)).toEqual({ hint: 100, pt: 100, training: 100 });
    const s = performanceScores(half, 4, maxima);
    expect(s.hint).toBeCloseTo(50);
    expect(s.training).toBeCloseTo(50);
  });

  it('내 돌파가 낮으면 그만큼 낮다(비교 대상은 풀돌)', () => {
    expect(performanceScores(best, 0, maxima).training).toBeCloseTo(20);
  });

  it('항목 하나라도 자료가 없으면 묶음은 null(가점 보류)', () => {
    const missing = card('c', 1, { race: [null, null, null, null, null] });
    const r = relativePerformance(missing, 4, peerMaxima([missing, best]));
    expect(r.pt.score).toBeNull();
    expect(r.hint.score).toBe(100);
    expect(r.pt.terms.find((t) => t.metric === 'race')).toMatchObject({ value: null, score: null });
  });

  it('유형·등급이 다르면 비교하지 않는다', () => {
    const stamina = { ...half, id: 's', type: 'stamina' as const };
    expect(performanceScores(stamina, 4, peerMaxima([best, stamina])).training).toBe(100);
  });

  it('최댓값이 0인 항목은 0점', () => {
    const zero = card('z', 1, { motivation: [0, 0, 0, 0, 0] });
    const r = relativePerformance(zero, 4, peerMaxima([zero]));
    expect(r.training.terms.find((t) => t.metric === 'motivation')!.score).toBe(0);
  });
});

describe('고유 효과가 세는 스킬의 종류', () => {
  const kinds = (...effects: [type: number, value: number, target?: number][]) =>
    bonusSkillKinds({
      groups: effects.map(([type, value, target = null]) => ({
        baseTime: 30000,
        cooldown: null,
        precondition: '',
        condition: '',
        effects: [{ type, value, target: target as number | null }],
      })),
    });

  it('속도(목표·현재), 가속, 회복을 효과 종류로 가른다', () => {
    expect(kinds([27, 1500])).toEqual(['speed']);
    expect(kinds([22, 1500, 1])).toEqual(['speed']);
    expect(kinds([31, 2000])).toEqual(['accel']);
    expect(kinds([9, 150])).toEqual(['recovery']);
    expect(kinds([1, 400000], [28, 350])).toEqual([]);
  });
  it('효과가 둘이면 둘 다, 다른 주자에게 걸거나 나빠지는 것은 뺀다', () => {
    expect(kinds([9, 550], [27, 3500], [9, 100])).toEqual(['speed', 'recovery']);
    expect(kinds([31, 4000], [9, -200])).toEqual(['accel']);
    expect(kinds([27, 2500, 9])).toEqual([]);
  });
});

describe('고유 효과가 세는 스킬의 수', () => {
  const effect = (...types: number[]) => ({
    groups: [
      {
        baseTime: 30000,
        cooldown: null,
        precondition: '',
        condition: '',
        effects: types.map((type) => ({ type, value: 1500, target: null })),
      },
    ],
  });
  /** 금색 g1 위, 하위 w1. 나머지는 혼자 */
  const skills = {
    g1: { kind: 'rare', upper: [], detail: effect(27) },
    w1: { kind: 'normal', upper: ['g1'], detail: effect(27) },
    w2: { kind: 'normal', upper: [], detail: effect(22) },
    a1: { kind: 'normal', upper: [], detail: effect(31) },
    both: { kind: 'rare', upper: [], detail: effect(27, 9) },
    lowerOfBoth: { kind: 'normal', upper: ['both'], detail: effect(27) },
    u1: { kind: 'unique', upper: [], detail: effect(27) },
    i1: { kind: 'inherited', upper: [], detail: effect(27) },
    e1: { kind: 'evolution', upper: [], detail: effect(27) },
    bare: { kind: 'normal', upper: [], detail: undefined },
  } as Record<string, { kind: string; upper: string[]; detail?: ReturnType<typeof effect> }>;
  const index = {
    byId: (id: string) => skills[id],
    upper: (id: string) => skills[id]?.upper ?? [id],
  } as unknown as Parameters<typeof countBonusSkills>[2];
  const count = (ids: string[], kind: 'speed' | 'accel' | 'recovery' = 'speed') =>
    countBonusSkills(ids, kind, index, (id) => skills[id]?.detail);

  it('한 종류만인 일반·레어를 세고, 같은 계열은 하나로 센다', () => {
    expect(count(['g1', 'w1', 'w2', 'w2', 'a1'])).toEqual({ count: 2, unsure: 0 });
    expect(count(['w1', 'a1'], 'accel')).toEqual({ count: 1, unsure: 0 });
    expect(count([])).toEqual({ count: 0, unsure: 0 });
  });
  it('두 종류에 걸치거나 고유·계승·진화면 세지 않고 모르는 것으로 알린다', () => {
    expect(count(['w2', 'both', 'u1', 'i1', 'e1'])).toEqual({ count: 1, unsure: 4 });
    expect(count(['both'], 'recovery')).toEqual({ count: 0, unsure: 1 });
    // 같은 계열을 이미 셌으면 모르는 것으로 두지 않는다
    expect(count(['both', 'lowerOfBoth'])).toEqual({ count: 1, unsure: 0 });
  });
  it('자료에 없는 스킬과 상세가 없는 스킬은 세지 않는다', () => {
    expect(count(['없음', 'bare', 'w1'])).toEqual({ count: 1, unsure: 0 });
  });
});
