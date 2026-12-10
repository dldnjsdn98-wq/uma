/**
 * T07 완료 기준 2: 목표 기반 추천이 목표 핵심 스킬(필수·핵심 등급)을 덮는 비율 리포트.
 * 실제 데이터로 목표 프로필(@uma/domain/goal)을 만들고, 보유 시나리오(골든 균형 덱의 보유 SSR 16세트,
 * 돌파는 id로 정한 0~4)마다 목표 가중치 / 현행 고정 가중치로 설계해 확보율을 비교한다.
 *
 * `DECK_REPORT=1 pnpm vitest run tools/golden/test/deck-coverage.test.ts`로 돌리면
 * docs/tasks/img/T07-coverage.md에 표를 쓴다.
 */
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { designFactorDeck, type Weighting } from '@uma/domain/deck';
import { buildGoalProfile } from '@uma/domain/goal';
import { buildSkillIndex } from '@uma/domain/skills';
import type { LimitBreak } from '@uma/schema';
import type {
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

interface Row {
  goal: string;
  targets: number;
  goalRatio: number;
  fixedRatio: number;
  inherit: number;
}

function run(): Row[] {
  return GOALS.map(([id, pace]) => {
    const profile = profileFor(id, pace);
    const ratios = (weighting: Weighting) =>
      scenarios.map(
        (owned) =>
          designFactorDeck(
            {
              supports,
              performance,
              index,
              basis: 'mine',
              ownership: ownershipOf(owned),
              weighting,
            },
            profile,
          ).coverage,
      );
    const goal = ratios('goal');
    const fixed = ratios('fixed');
    const avg = (xs: { ratio: number }[]) => xs.reduce((n, x) => n + x.ratio, 0) / xs.length;
    return {
      goal: `${profile.race.name} · 각질 ${pace}`,
      targets: goal[0]!.targets.length,
      goalRatio: avg(goal),
      fixedRatio: avg(fixed),
      inherit: goal[0]!.byStatus.inherit,
    };
  });
}

describe('목표 핵심 스킬 확보율', () => {
  const rows = run();

  it('목표마다 목표 기반이 현행 고정 가중치보다 목표 핵심 스킬을 덜 덮지 않는다', () => {
    for (const r of rows) {
      expect(r.targets, r.goal).toBeGreaterThan(0);
      expect(r.goalRatio, r.goal).toBeGreaterThanOrEqual(r.fixedRatio);
    }
  });

  if (process.env.DECK_REPORT) {
    it('리포트 쓰기', () => {
      const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
      const lines = [
        '# T07 목표 핵심 스킬 확보율',
        '',
        `보유 시나리오 ${scenarios.length}세트(골든 균형 덱의 보유 SSR, 돌파 = id mod 5, 성능 기준 내 돌파) 평균. 대상 = 필수·핵심 등급 중 적합하고 흰 인자로 남길 수 있는 스킬. "계승 필요" = 어느 서포트로도 얻을 수 없는 대상 수.`,
        '',
        '| 목표 | 대상 | 목표 기반 | 현행 고정(1000/60/40) | 차이 | 계승 필요 |',
        '|---|---:|---:|---:|---:|---:|',
        ...rows.map(
          (r) =>
            `| ${r.goal} | ${r.targets} | ${pct(r.goalRatio)} | ${pct(r.fixedRatio)} | ${((r.goalRatio - r.fixedRatio) * 100).toFixed(1)}p | ${r.inherit} |`,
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
