/**
 * T07 완료 기준 2: 목표 기반 추천이 목표 핵심 스킬(필수·핵심 등급)을 덮는 비율 리포트.
 * 실제 데이터로 목표 프로필(@uma/domain/goal)을 만들고, 보유 시나리오(골든 균형 덱의 보유 SSR 16세트,
 * 돌파는 id로 정한 0~4)마다 덱 핵심 기준 변경 전·후, 수완가, 현행 고정 가중치로 설계해 확보율을 비교한다.
 *
 * `DECK_REPORT=1 pnpm vitest run tools/golden/test/deck-coverage.test.ts`로 돌리면
 * docs/tasks/img/T07-coverage.md에 표를 쓴다.
 */
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DECK_CORE,
  designFactorDeck,
  factorEligible,
  priorityTargets,
  type Weighting,
} from '@uma/domain/deck';
import { guideTargetsFor } from '@uma/domain/guides';
import { buildGoalProfile } from '@uma/domain/goal';
import { buildSkillIndex } from '@uma/domain/skills';
import type { LimitBreak } from '@uma/schema';
import type {
  GuideFile,
  GuidesManifest,
  CourseFile,
  MarginsFile,
  SupportPerformanceFile,
  SupportsFile,
} from '@uma/schema/data';
import type { Goal, GoalPace } from '@uma/schema/goal';
import { competitionsFile, readJson, skillDetailsFile, skillIndexFile } from './load.ts';

const supports = readJson<SupportsFile>('packages/data/generated/supports.json').items;
const performance = readJson<SupportPerformanceFile>(
  'packages/data/generated/support-performance.json',
).items;
const detailsFile = skillDetailsFile();
const index = buildSkillIndex(skillIndexFile(), detailsFile);
const details = new Map(detailsFile.items.map((d) => [d.id, d]));
const competitions = competitionsFile().items;
const scenarios = readJson<{ cases: { ownedSsr: string[] }[] }>(
  'fixtures/golden/balanced-deck.json',
).cases.map((c) => c.ownedSsr);

const tryRead = <T>(rel: string): T | null => {
  try {
    return readJson<T>(rel);
  } catch {
    return null;
  }
};

function goalFor(competitionId: string, pace: GoalPace): Goal {
  return {
    id: `${competitionId}-${pace}`,
    name: competitionId,
    target: { kind: 'competition', competitionId },
    pace,
    runnerCardId: null,
    adjustments: { required: [], excluded: [], weights: {} },
    balance: null,
    valuator: 'auto',
    createdAt: '',
    updatedAt: '',
  };
}

function profileFor(competitionId: string, pace: GoalPace) {
  const comp = competitions.find((c) => c.id === competitionId)!;
  const key = comp.courseKey;
  return buildGoalProfile(goalFor(competitionId, pace), {
    skills: index.all,
    details,
    competitions,
    course: key
      ? (tryRead<CourseFile>(`packages/data/generated/courses/${key}.json`)?.course ?? null)
      : null,
    margins: key ? tryRead<MarginsFile>(`packages/data/generated/margins/${key}.json`) : null,
  })!;
}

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
const BEFORE = { ratio: 0.5, top: 15 };

interface Stat {
  targets: number;
  covered: number;
  ratio: number;
  inherit: number;
}
interface Row {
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

function run(): Row[] {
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

interface GuideRow {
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
function runGuides(): GuideRow[] {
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

describe('목표 핵심 스킬 확보율', () => {
  const rows = run();

  it('목표마다 목표 기반이 현행 고정 가중치보다 목표 핵심 스킬을 덜 덮지 않는다', () => {
    for (const r of rows) {
      expect(r.after.targets, r.goal).toBeGreaterThan(0);
      expect(r.after.ratio, r.goal).toBeGreaterThanOrEqual(r.fixed.ratio - 1e-9); // 같은 확보율의 평균 부동소수 오차 허용;
    }
  });

  const guideRows = runGuides();

  it('공략이 있으면 공략 기준 덱이 목표 점수 기준 덱보다 공략 대상을 덜 덮지 않는다', () => {
    expect(guideRows.length).toBeGreaterThan(0);
    for (const r of guideRows) {
      expect(r.withGuide, r.goal).toBeGreaterThanOrEqual(r.withScore - 1e-9);
      expect(r.top10Guide, r.goal).toBeGreaterThanOrEqual(r.top10Score - 1e-9);
    }
  });

  it('대상을 넓히면 목표마다 덱이 덮는 목표 스킬 수가 늘어난다', () => {
    for (const r of rows) expect(r.after.covered, r.goal).toBeGreaterThan(r.before.covered);
  });

  if (process.env.DECK_REPORT) {
    it('리포트 쓰기', () => {
      const pct = (v: number) => `${(v * 100).toFixed(0)}%`;
      const n1 = (v: number) => v.toFixed(1);
      const cell = (s: Stat) =>
        `${n1(s.covered)}/${n1(s.targets)} (${pct(s.ratio)}) · ${n1(s.inherit)}`;
      const mean = (f: (r: Row) => number) => rows.reduce((n, r) => n + f(r), 0) / rows.length;
      const meanStat = (k: 'before' | 'after' | 'shrewd' | 'fixed'): Stat => ({
        targets: mean((r) => r[k].targets),
        covered: mean((r) => r[k].covered),
        ratio: mean((r) => r[k].ratio),
        inherit: mean((r) => r[k].inherit),
      });
      const lines = [
        '# T07 목표 핵심 스킬 확보율',
        '',
        `보유 시나리오 ${scenarios.length}세트(골든 균형 덱의 보유 SSR, 돌파 = id mod 5, 성능 기준 내 돌파) 평균.`,
        '칸 = **덱이 덮는 대상 수/대상 수 (비율) · 계승 필요 수**. 대상 = 흰 인자로 남길 수 있는 목표 상위 스킬과 필수, "덮음" = 덱 카드나 인자작 대상 본체로 얻음, "계승 필요" = 어느 서포트로도 얻을 수 없는 대상.',
        '',
        `- 변경 전: 최고 점수 × ${BEFORE.ratio} 이상, 최대 ${BEFORE.top}개`,
        `- 변경 후: 최고 점수 × ${DECK_CORE.ratio} 이상, 최대 ${DECK_CORE.top}개(수완가 없음 / 있음)`,
        '- 현행 고정: 변경 후 대상을 현행 고정 가중치(1000/60/40)로 설계했을 때',
        '',
        '| 목표 | 변경 전 | 변경 후 | 변경 후 + 수완가 | 현행 고정 |',
        '|---|---:|---:|---:|---:|',
        ...rows.map(
          (r) =>
            `| ${r.goal} | ${cell(r.before)} | ${cell(r.after)} | ${cell(r.shrewd)} | ${cell(r.fixed)} |`,
        ),
        `| **평균** | ${cell(meanStat('before'))} | ${cell(meanStat('after'))} | ${cell(meanStat('shrewd'))} | ${cell(meanStat('fixed'))} |`,
        '',
        '## 공략이 있는 목표',
        '',
        '목표에 맞는 공략(같은 대회·각질)의 스킬 우선순위가 있으면 그 목록(흰 인자 대상으로 바꾼 것)이 덱 대상이 된다. 칸 = 덱이 덮는 공략 대상 수(16세트 평균).',
        '',
        '| 목표 | 공략 | 공략 대상 | 공략 기준 덱 | 목표 점수 기준 덱 | 상위 10개: 공략 기준 / 목표 점수 기준 |',
        '|---|---|---:|---:|---:|---:|',
        ...guideRows.map(
          (r) =>
            `| ${r.goal} | ${r.guideKey} | ${r.targets} | ${n1(r.withGuide)} | ${n1(r.withScore)} | ${n1(r.top10Guide)} / ${n1(r.top10Score)} |`,
        ),
        '',
      ];
      writeFileSync(
        new URL('../../../docs/tasks/img/T07-coverage.md', import.meta.url),
        lines.join('\n'),
      );
    });
  }
});
