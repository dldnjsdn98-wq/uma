/**
 * 목표 적합 점수 예시(T12 완료 기준 3). 실제 데이터로 cm39(한신 잔디 2200, 확정) 선행 목표를 만들고
 * 성격이 다른 예시 개체 다섯의 점수·분야별 점수를 비교한다.
 * `FACTORS_SCORE_REPORT=1`이면 docs/tasks/T12-score-report.md를 쓴다(사용자 확인용).
 */
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildGoalProfile } from '@uma/domain/goal';
import {
  buildFactorCatalog,
  classifyFactor,
  factorContextFromProfile,
  goalScore,
  type GoalScore,
} from '@uma/domain/factors';
import { buildSkillIndex } from '@uma/domain/skills';
import type { Course, FactorCatalogFile, FactorDetailsFile, MarginsFile } from '@uma/schema/data';
import type { FactorEntry, FactorStars } from '@uma/schema/factors';
import type { Goal } from '@uma/schema/goal';
import { competitionsFile, readJson, skillDetailsFile, skillIndexFile } from './load.ts';

const indexFile = skillIndexFile();
const detailsFile = skillDetailsFile();
const index = buildSkillIndex(indexFile, detailsFile);
const catalog = buildFactorCatalog({
  skills: indexFile.items,
  details: readJson<FactorDetailsFile>('packages/data/generated/factor-details.json').items,
  catalog: readJson<FactorCatalogFile>('packages/data/generated/factor-catalog.json'),
});
const goal: Goal = {
  id: 'g',
  name: 'cm39 선행',
  target: { kind: 'competition', competitionId: 'cm39' },
  pace: '2',
  runnerCardId: null,
  adjustments: { required: [], excluded: [], weights: {} },
  balance: null,
  valuator: 'auto',
  createdAt: '2026-12-10',
  updatedAt: '2026-12-10',
};
const profile = buildGoalProfile(goal, {
  skills: index.all,
  details: new Map(detailsFile.items.map((d) => [d.id, d])),
  competitions: competitionsFile().items,
  course: readJson<{ course: Course }>('packages/data/generated/courses/10906.json').course,
  margins: readJson<MarginsFile>('packages/data/generated/margins/10906.json'),
})!;
const ctx = factorContextFromProfile(profile);

// 흰 인자로 쓸 수 있는(사전에 있는 흰 스킬 인자) 목표 스킬: 가치 순 / 발동 불가
const whiteBy = (pred: (score: number, suitable: boolean) => boolean) =>
  profile.skills
    .filter((v) => pred(v.score, v.suitable))
    .map((v) => index.byId(v.skillId)!)
    .filter((s) => s && catalog.get(s.name)?.category === 'skill')
    .map((s) => s.name);
const topWhite = whiteBy((s, ok) => ok && s > 0);
const badWhite = whiteBy((_, ok) => !ok);
const topUnique = profile.skills
  .filter((v) => v.suitable && v.obtainable)
  .map((v) => index.byId(v.skillId)!)
  .filter((s) => s?.inherited && catalog.get(s.name)?.category === 'unique')
  .map((s) => s.name);

type Spec = [string, string, [string, number][]];
const specs: Spec[] = [
  [
    '균형형',
    '청3 + 맞는 적2 + 고유2 + 상위 흰 3종 2★',
    [
      ['스피드', 3],
      ['중거리', 2],
      [topUnique[0]!, 2],
      ...topWhite.slice(0, 3).map((n): [string, number] => [n, 2]),
    ],
  ],
  [
    '스킬 몰빵',
    '청1(근성) + 안 맞는 적3(더트) + 상위 흰 8종 3★',
    [['근성', 1], ['더트', 3], ...topWhite.slice(0, 8).map((n): [string, number] => [n, 3])],
  ],
  [
    '적성만',
    '청3(스태미나) + 맞는 적3(잔디)',
    [
      ['스태미나', 3],
      ['잔디', 3],
    ],
  ],
  [
    '엉뚱',
    '청1(지능) + 안 맞는 적3(장거리) + 발동 불가 흰 4종 3★',
    [['지능', 1], ['장거리', 3], ...badWhite.slice(0, 4).map((n): [string, number] => [n, 3])],
  ],
  [
    '고급 부모',
    '청3 + 맞는 적3 + 고유3 + 상위 흰 5종 3★',
    [
      ['스피드', 3],
      ['중거리', 3],
      [topUnique[0]!, 3],
      ...topWhite.slice(0, 5).map((n): [string, number] => [n, 3]),
    ],
  ],
];

const results = specs.map(([name, desc, factors]) => {
  const rows = factors.map(([n, s], i): FactorEntry => ({
    id: `${i}`,
    name: n,
    stars: s as FactorStars,
    reviewed: true,
    sources: ['예시'],
  }));
  const classified = rows.map((r) => classifyFactor(r, catalog, ctx));
  return { name, desc, factors, score: goalScore(classified, profile, catalog) };
});
const byName = (n: string) => results.find((r) => r.name === n)!.score;

describe('목표 적합 점수(실제 데이터, cm39 선행)', () => {
  it('예시 개체 순서: 고급 부모 > 균형형 > 스킬 몰빵·적성만 > 엉뚱', () => {
    expect(topWhite.length).toBeGreaterThanOrEqual(8);
    expect(byName('고급 부모').score).toBeGreaterThan(byName('균형형').score);
    expect(byName('균형형').score).toBeGreaterThan(byName('스킬 몰빵').score);
    expect(byName('균형형').score).toBeGreaterThan(byName('적성만').score);
    expect(byName('엉뚱').score).toBeLessThan(byName('적성만').score);
    expect(byName('엉뚱').parts.skills.points).toBe(0);
    expect(byName('스킬 몰빵').missingAptitudes).toContain('ground');
    for (const r of results) expect(r.score.score).toBeLessThanOrEqual(100);
  });

  it('보고서', () => {
    if (!process.env.FACTORS_SCORE_REPORT) return;
    const part = (s: GoalScore, p: keyof GoalScore['parts']) =>
      `${Math.round(s.parts[p].points)}/${s.parts[p].max}`;
    const lines = [
      '# T12 목표 적합 점수 예시 리포트',
      '',
      `- 목표: **${profile.race.name}** (한신 잔디 2200m, 확정), 각질 선행, 평가기 ${profile.valuator.label}`,
      `- 생성: \`FACTORS_SCORE_REPORT=1 pnpm vitest run tools/golden/test/factor-score.test.ts\` (실제 데이터, 예시 개체는 가상)`,
      '- 점수 = 목표 스킬 45 + 적성 25 + 능력치 15 + 고유·시나리오 15. 분야마다 `1 - e^(-ln10·x/기준)`으로 포화(기준에서 90%)',
      `- 기준값: 목표 스킬 = 상위 4개 score 합 ${profile.skills
        .filter((v) => v.suitable && v.obtainable && v.score > 0)
        .slice(0, 4)
        .reduce((n, v) => n + v.score, 0)
        .toFixed(
          2,
        )}, 적성 3★, 능력치 3★(가장 중요한 스탯 = ${profile.statProfile.order[0]}), 고유 = 상위 10개 평균 score`,
      '',
      '| 개체 | 구성 | 점수 | 목표 스킬 | 적성 | 능력치 | 고유·시나리오 | 빠진 적성 |',
      '|---|---|---:|---:|---:|---:|---:|---|',
      ...results.map(
        (r) =>
          `| ${r.name} | ${r.desc} | **${r.score.score}** | ${part(r.score, 'skills')} | ${part(r.score, 'aptitude')} | ${part(r.score, 'stats')} | ${part(r.score, 'unique')} | ${r.score.missingAptitudes.join(', ') || '—'} |`,
      ),
      '',
      '## 개체별 인자와 기여',
      '',
      ...results.flatMap((r) => [
        `### ${r.name} — ${r.score.score}점`,
        '',
        `인자: ${r.factors.map(([n, s]) => `${n} ${'★'.repeat(s)}`).join(', ')}`,
        '',
        '| 인자 | 분야 | 원값(체감 전) |',
        '|---|---|---:|',
        ...r.score.contributions.map(
          (c) => `| ${c.factor} ${'★'.repeat(c.stars)} | ${c.part} | ${c.value} |`,
        ),
        '',
      ]),
      '## 확인할 점(사용자)',
      '',
      '- 분야 가중치(45/25/15/15)와 포화 기준이 감각에 맞는지',
      '- 스킬 몰빵 개체가 균형형보다 낮게 나오는 정도(체감·포화 강도)가 적당한지',
      '- 유전자는 적인자의 절반, 각성(능력치)은 청인자의 절반, 시나리오 3★ = 고유 기준의 30%로 본 값',
      '',
    ];
    writeFileSync(
      new URL('../../../docs/tasks/T12-score-report.md', import.meta.url),
      lines.join('\n'),
    );
  });
});
