/** 테스트용 작은 합성 데이터(실제 데이터 아님) */
import { buildCatalogView } from '@uma/data';
import { buildSkillIndex } from '@uma/domain/skills';
import type { Card, SkillIndexItem, Support, SupportPerformanceSlim } from '@uma/schema/data';
import type { GoalProfile, SkillValuation } from '@uma/schema/goal';
import type { DeckData } from './data.ts';
import type { DesignContext } from './model.ts';
import type { DeckState } from './store.ts';

const file = <T>(items: T[]) => ({ schemaVersion: 1 as const, meta: { sources: [] }, items });
const dates = { krDate: '2022-06-20', krEstimated: null, jpDate: '2021-02-24' };
function support(id: string, hint: string[], over: Partial<Support> = {}): Support {
  return {
    id,
    characterId: `20${id.slice(-2)}`,
    name: `서포트${id}`,
    title: '[테스트]',
    nameJa: id,
    titleJa: '',
    rarity: 3,
    type: 'speed',
    hintSkills: hint,
    eventSkills: [],
    dates,
    ...over,
  };
}
const card = (id: string, characterId: string, innate: string[] = []): Card =>
  ({
    id,
    characterId,
    name: `말${id}`,
    title: '[의상]',
    nameJa: id,
    titleJa: '',
    rarity: 3,
    limited: false,
    growth: { speed: 0, stamina: 0, power: 0, guts: 0, wit: 0 },
    aptitudes: {},
    skills: { unique: [], innate, awakening: [], event: [], evolution: [] },
    dates,
  }) as unknown as Card;
const skill = (id: string): SkillIndexItem => ({
  id,
  name: `스킬${id}`,
  localized: true,
  rarity: 1,
  category: 0,
  inherited: false,
  passive: false,
  factorEligible: true,
  cost: 100,
  versions: [],
  parents: [],
  conditionGroups: [],
  hintSupports: [],
  eventSupports: [],
});
const perf = (id: string): SupportPerformanceSlim => {
  const v = [1, 2, 3, 4, 5];
  return {
    id,
    rarity: 3,
    maxLevel: 50,
    levels: [30, 35, 40, 45, 50],
    values: Object.fromEntries(
      [
        'skillPt',
        'hintLevel',
        'hintRate',
        'race',
        'training',
        'friendship',
        'motivation',
        'specialty',
        'bond',
        'initialPt',
      ].map((k) => [k, v]),
    ) as SupportPerformanceSlim['values'],
  };
};

const supports = [support('30001', ['1']), support('30002', ['2']), support('30003', ['3'])];
export const data: DeckData = {
  catalog: buildCatalogView({
    cards: file([card('100101', '1001', ['3'])]),
    supports: file(supports),
    characters: file([]),
  }),
  index: buildSkillIndex(file(['1', '2', '3', '4'].map(skill))),
  performance: supports.map((s) => perf(s.id)),
  guides: [],
  skillOptions: new Map(),
  skillBonus: new Map(),
};
const valuation = (
  skillId: string,
  score: number,
  grade: SkillValuation['grade'],
): SkillValuation => ({
  skillId,
  judgement: { verdict: 'ok', reason: 'static-match', matches: 1, unknownKeys: [] },
  suitable: true,
  category: 'speed',
  lateAccel: false,
  recoveryPct: 0,
  value: score,
  source: 'heuristic',
  confidence: 'estimated',
  weight: 1,
  score,
  grade,
  obtainable: true,
  rank: 1,
  zones: [],
  reasons: [],
});
export const profile = {
  goal: {
    id: 'g',
    name: '목표',
    target: { kind: 'competition', competitionId: 'cm1' },
    pace: '2',
    runnerCardId: null,
  },
  skills: [
    valuation('1', 10, 'core'),
    valuation('2', 3, 'nice'),
    valuation('3', 8, 'core'),
    valuation('4', 9, 'core'),
  ],
  statProfile: {
    weights: { speed: 0.2, stamina: 0.2, power: 0.2, guts: 0.2, wit: 0.2 },
    order: [],
  },
  balance: [],
  adjustments: { required: [], excluded: [], weights: {} },
  recovery: {},
  valuator: { id: 'heuristic' },
  index: { '1': 0, '2': 1, '3': 2, '4': 3 },
} as unknown as GoalProfile;
const owned = new Set(['30001', '30002']);
export const ctxOf = (state: DeckState): DesignContext => ({
  data,
  profile,
  state,
  ownership: {
    hasSupport: (id) => owned.has(id),
    supportLB: (id) => (owned.has(id) ? 1 : undefined),
  },
  includeUpcoming: true,
  today: '2026-12-10',
  skillRequired: new Set(),
  skillBookmarks: new Set(),
});
