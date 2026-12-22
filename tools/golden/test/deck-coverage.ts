/** 목표 기반 덱의 확보율 재기(deck-coverage.test.ts·리포트 공용). 입력은 실제 데이터와 골든 균형 덱의 보유 SSR 16세트 */
import {
  DECK_CORE,
  designFactorDeck,
  factorEligible,
  priorityTargets,
  type Weighting,
} from '@uma/domain/deck';
import { guideTargetsFor } from '@uma/domain/guides';
import type { LimitBreak } from '@uma/schema';
import type {
  GuideFile,
  GuidesManifest,
  SupportPerformanceFile,
  SupportsFile,
} from '@uma/schema/data';
import type { GoalPace } from '@uma/schema/goal';
import { index, profileFor } from './goals.ts';
import { readJson } from './load.ts';

const supports = readJson<SupportsFile>('packages/data/generated/supports.json').items;
const performance = readJson<SupportPerformanceFile>(
  'packages/data/generated/support-performance.json',
).items;
export const scenarios = readJson<{ cases: { ownedSsr: string[] }[] }>(
  'fixtures/golden/balanced-deck.json',
).cases.map((c) => c.ownedSsr);

const GOALS: [string, GoalPace][] = [
  ['cm39', '1'],
  ['cm39', '2'],
  ['cm39', '3'],
  ['cm39', '4'],
  ['loh12', '2'],
  ['cm40', '3'],
  ['cm41', '1'],
  ['cm42', '2'],
  ['cm43', '4'],
];

const rarity = new Map(supports.map((s) => [s.id, s.rarity]));
function ownershipOf(owned: readonly string[]) {
  const set = new Set(owned);
  return {
    hasSupport: (id: string) => rarity.get(id)! < 3 || set.has(id),
    supportLB: (id: string): LimitBreak | undefined =>
      rarity.get(id)! < 3 ? 4 : set.has(id) ? ((Number(id) % 5) as LimitBreak) : undefined,
  };
}

/** T07 첫 버전의 덱 핵심 기준(비교용) */
export const BEFORE = { ratio: 0.5, top: 15 };

export interface Stat {
  targets: number;
  covered: number;
  ratio: number;
  inherit: number;
}
export interface Row {
  goal: string;
  before: Stat;
  after: Stat;
  shrewd: Stat;
  fixed: Stat;
}

function measure(
  profile: ReturnType<typeof profileFor>,
  o: { weighting?: Weighting; core?: { ratio: number; top: number }; discount?: number },
): Stat {
  const all = scenarios.map(
    (owned) =>
      designFactorDeck(
        { supports, performance, index, basis: 'mine', ownership: ownershipOf(owned), ...o },
        profile,
      ).coverage,
  );
  const avg = (f: (c: (typeof all)[number]) => number) =>
    all.reduce((n, c) => n + f(c), 0) / all.length;
  return {
    targets: avg((c) => c.targets.length),
    covered: avg((c) => c.covered),
    ratio: avg((c) => c.ratio),
    inherit: avg((c) => c.byStatus.inherit),
  };
}

export function measureGoals(): Row[] {
  return GOALS.map(([id, pace]) => {
    const profile = profileFor(id, pace);
    return {
      goal: `${profile.race.name} · 각질 ${pace}`,
      before: measure(profile, { core: BEFORE }),
      after: measure(profile, {}),
      shrewd: measure(profile, { discount: 10 }),
      fixed: measure(profile, { weighting: 'fixed' }),
    };
  });
}

const guides = readJson<GuidesManifest>('packages/data/generated/guides/manifest.json').items.map(
  (e) => readJson<GuideFile>(`packages/data/generated/guides/${e.key}.json`),
);

export interface GuideRow {
  goal: string;
  guideKey: string;
  targets: number;
  /** 공략 우선순위로 설계한 덱이 공략 대상을 덮는 수 */
  withGuide: number;
  /** 목표 점수 기준 덱이 같은 공략 대상을 덮는 수 */
  withScore: number;
  /** 공략 상위 10개 중 덮는 수 */
  top10Guide: number;
  top10Score: number;
}

/** 공략이 있는 목표: 공략 대상(우선순위 → 흰 인자 대상)을 공략 기준 / 목표 점수 기준 덱이 덮는 수 */
export function measureGuides(): GuideRow[] {
  const eligible = factorEligible(index);
  return GOALS.flatMap(([id, pace]) => {
    const profile = profileFor(id, pace);
    const t = guideTargetsFor(guides, profile.goal, { profile });
    if (!t?.prioritizedSkillIds.length) return [];
    const targets = priorityTargets(t.prioritizedSkillIds, index, eligible).slice(0, DECK_CORE.top);
    // 흰 인자 대상이 하나도 없으면 덱은 목표 점수 기준을 쓴다(공략 기준 아님)
    if (!targets.length) return [];
    const top10 = targets.slice(0, 10);
    let withGuide = 0;
    let withScore = 0;
    let top10Guide = 0;
    let top10Score = 0;
    for (const owned of scenarios) {
      const base = {
        supports,
        performance,
        index,
        basis: 'mine' as const,
        ownership: ownershipOf(owned),
      };
      const g = designFactorDeck(
        { ...base, guidePriority: t.prioritizedSkillIds },
        profile,
      ).covered;
      const sc = designFactorDeck(base, profile).covered;
      withGuide += targets.filter((x) => g.has(x)).length;
      withScore += targets.filter((x) => sc.has(x)).length;
      top10Guide += top10.filter((x) => g.has(x)).length;
      top10Score += top10.filter((x) => sc.has(x)).length;
    }
    const n = scenarios.length;
    return [
      {
        goal: `${profile.race.name} · 각질 ${pace}`,
        guideKey: t.guideKey,
        targets: targets.length,
        withGuide: withGuide / n,
        withScore: withScore / n,
        top10Guide: top10Guide / n,
        top10Score: top10Score / n,
      },
    ];
  });
}
