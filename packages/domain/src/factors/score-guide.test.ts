import { describe, expect, it } from 'vitest';
import type { GoalProfile } from '@uma/schema/goal';
import {
  buildFactorCatalog,
  classifyFactor,
  goalScore,
  statWeightsFor,
  NO_GOAL_CONTEXT,
} from './index.ts';

const profile = {
  skills: [],
  index: {},
  balance: [],
  statProfile: {
    weights: { speed: 0.4, stamina: 0.2, power: 0.2, guts: 0.1, wit: 0.1 },
    order: ['speed', 'stamina', 'power', 'guts', 'wit'],
  },
  race: { ground: 1 },
  course: { distanceType: 'middle' },
  goal: { pace: '2' },
} as unknown as GoalProfile;
const catalog = buildFactorCatalog({
  skills: [],
  details: [],
  catalog: { items: [], raceNames: [] },
});
const rows = (names: [string, 1 | 2 | 3][]) =>
  names.map(([name, stars]) =>
    classifyFactor(
      { id: name, name, stars, reviewed: true, sources: ['t'] },
      catalog,
      NO_GOAL_CONTEXT,
    ),
  );

describe('능력치 비중: 공략 목표 스탯 우선', () => {
  it('공략이 없으면 코스 추정(가장 큰 비중 = 1)', () => {
    expect(statWeightsFor(profile, null)).toEqual({
      source: 'course',
      weights: { speed: 1, stamina: 0.5, power: 0.5, guts: 0.25, wit: 0.25 },
    });
    // 값이 모두 null이면 공략이 정하지 않은 것
    expect(statWeightsFor(profile, { speed: null, stamina: null }).source).toBe('course');
  });
  it('공략 목표 스탯 ÷ 가장 큰 목표, 정하지 않은 스탯은 코스 추정', () => {
    const r = statWeightsFor(profile, {
      speed: 1200,
      stamina: 1200,
      power: 900,
      guts: null,
      wit: 600,
    });
    expect(r.source).toBe('guide');
    expect(r.weights).toEqual({ speed: 1, stamina: 1, power: 0.75, guts: 0.25, wit: 0.5 });
  });
  it('goalScore: 공략이 스태미나를 높게 보면 스태미나 청인자가 더 큰 점수', () => {
    const stamina = rows([['스태미나', 3]]);
    const course = goalScore(stamina, profile, catalog);
    const guide = goalScore(stamina, profile, catalog, {
      guideStats: { speed: 1200, stamina: 1200, power: 1000, guts: 400, wit: 600 },
    });
    expect(course.statSource).toBe('course');
    expect(guide.statSource).toBe('guide');
    expect(guide.parts.stats.raw).toBe(3);
    expect(course.parts.stats.raw).toBe(1.5);
    expect(guide.parts.stats.points).toBeGreaterThan(course.parts.stats.points);
  });
});
