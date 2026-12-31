/** 목표 기반 덱의 확보율 재기(deck-coverage.test.ts·리포트 공용). 입력은 실제 데이터와 골든 균형 덱의 보유 SSR 16세트 */
import {
  DECK_CORE,
  designFactorDeck,
  factorEligible,
  priorityTargets,
  type DesignInput,
  type Weighting,
} from '@uma/domain/deck';
import { guideTargetsFor } from '@uma/domain/guides';
import type { LimitBreak } from '@uma/schema';
import type {
  GuideFile,
  GuidesManifest,
  SupportPerformanceFile,
  SupportsFile,
  SupportSkillOptionsFile,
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

const skillOptions = new Map(
  readJson<SupportSkillOptionsFile>('packages/data/generated/support-skill-options.json').items.map(
    (o) => [o.id, o.options],
  ),
);

/** 덱 화면과 같이 이벤트 선택지를 반영해 설계한다 */
export function design(
  o: Partial<DesignInput> & { owned: readonly string[] },
  profile: ReturnType<typeof profileFor>,
) {
  const { owned, ...rest } = o;
  const input: DesignInput = {
    supports,
    performance,
    index,
    basis: 'mine',
    ownership: ownershipOf(owned),
    skillOptions,
    ...rest,
  };
  return designFactorDeck(input, profile);
}

const GOALS: [string, GoalPace][] = [
  ['cm39', '1'],
  ['cm39', '2'],
  ['cm39', '3'],
  ['cm39', '4'],
  ['loh12', '2'],
  ['cm40', '1'],
  ['cm40', '2'],
  ['cm40', '3'],
  ['cm40', '4'],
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
  const all = scenarios.map((owned) => design({ owned, ...o }, profile).coverage);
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
      const g = design({ owned, guidePriority: t.prioritizedSkillIds }, profile).covered;
      const sc = design({ owned }, profile).covered;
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

/** 153건 비교의 목표: 앞으로 열릴 대회 */
const COMING: [string, GoalPace][] = [
  ['cm40', '2'],
  ['cm40', '3'],
  ['cm40', '4'],
  ['cm41', '1'],
  ['cm41', '3'],
  ['cm42', '2'],
  ['cm43', '4'],
  ['cm43', '2'],
  ['loh12', '2'],
];

/** 공략이 적은 스킬 하나의 점수(나머지 핵심은 1) */
export const GUIDE = 1000;

/**
 * 핵심을 가장 많이 새로 주는 카드부터 고르는 단순한 탐색을, 첫 카드를 모두 바꿔 가며 돌린 최고 점수.
 * 추천 덱과 따로 만든 비교 기준이다
 */
function greedyCore({ candidates, skills }: ReturnType<typeof design>): number {
  // 공략이 적은 스킬 하나는 나머지 핵심을 모두 더한 것보다 앞선다
  const core = new Map(skills.filter((s) => s.core).map((s) => [s.id, s.guide ? GUIDE : 1]));
  const worth = (ids: Iterable<string>) => [...ids].reduce((n, id) => n + (core.get(id) ?? 0), 0);
  const plays = candidates.flatMap((card) =>
    (card.options?.length ? card.options : [card.skills.map((s) => s.id)]).map((ids) => ({
      card,
      ids: ids.filter((id) => core.has(id)),
    })),
  );
  const fill = (first: (typeof plays)[number]) => {
    const got = new Set(first.ids);
    const deck = [first];
    while (deck.length < 6) {
      let best: { play: (typeof plays)[number]; n: number } | null = null;
      for (const play of plays) {
        if (!play.card.owned && deck.some((p) => !p.card.owned)) continue;
        if (deck.some((p) => p.card.characterId === play.card.characterId)) continue;
        const n = worth(play.ids.filter((id) => !got.has(id)));
        if (n > (best?.n ?? 0)) best = { play, n };
      }
      if (!best) break;
      deck.push(best.play);
      for (const id of best.play.ids) got.add(id);
    }
    return worth(got);
  };
  return Math.max(...plays.filter((p) => p.ids.length).map(fill));
}

export interface CoverRow {
  goal: string;
  /** 보유 세트 번호(마지막은 출시된 SSR 전부) */
  owned: number;
  /** 공략이 적은 스킬 수 × GUIDE + 나머지 핵심 수 */
  found: number;
  greedy: number;
  proven: boolean;
}

/** 목표 9개 × 보유 17세트(골든 16세트 + `today`까지 나온 SSR 전부)에서 추천 덱이 챙기는 핵심 */
export function measureCover(today: string): CoverRow[] {
  const released = supports
    .filter((s) => s.rarity === 3 && (s.dates.krDate ?? s.dates.krEstimated ?? '9999') <= today)
    .map((s) => s.id);
  return COMING.flatMap(([id, pace]) => {
    const profile = profileFor(id, pace);
    const guidePriority = guideTargetsFor(guides, profile.goal, { profile })?.prioritizedSkillIds;
    return [...scenarios, released].map((owned, k) => {
      const usable = new Set([...released, ...owned]);
      const d = design({ owned, guidePriority, allowed: (x) => usable.has(x) }, profile);
      return {
        goal: `${id}/${pace}`,
        owned: k,
        found: d.skills
          .filter((s) => s.core && d.covered.has(s.id))
          .reduce((n, s) => n + (s.guide ? GUIDE : 1), 0),
        greedy: greedyCore(d),
        proven: d.proven,
      };
    });
  });
}
