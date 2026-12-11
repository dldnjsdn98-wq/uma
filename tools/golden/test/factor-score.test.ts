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
  SCORE_TUNING,
  SCORE_WEIGHTS,
  goalScore,
  type GoalScore,
} from '@uma/domain/factors';
import { buildSkillIndex } from '@uma/domain/skills';
import type {
  Course,
  FactorCatalogFile,
  FactorDetailsFile,
  GuideFile,
  GuidesManifest,
  MarginsFile,
} from '@uma/schema/data';
import { guideTargetsFor } from '@uma/domain/guides';
import type { FactorStars } from '@uma/schema/factors';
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
const goalData = {
  skills: index.all,
  details: new Map(detailsFile.items.map((d) => [d.id, d])),
  competitions: competitionsFile().items,
  course: readJson<{ course: Course }>('packages/data/generated/courses/10906.json').course,
  margins: readJson<MarginsFile>('fixtures/golden/margins-10906-legacy.json'),
};
const profile = buildGoalProfile(goal, goalData)!;
/** 실제 CM39 공략(T08 GuideFile v3, 생성 데이터) */
const cm39Guides = readJson<GuidesManifest>('packages/data/generated/guides/manifest.json')
  .items.filter((i) => i.eventId === 'cm39')
  .map((i) => readJson<GuideFile>(`packages/data/generated/${i.file}`));
const PACES: Goal['pace'][] = ['escape', '1', '2', '3', '4'];
const PACE_LABEL: Record<Goal['pace'], string> = {
  escape: '대도주',
  '1': '도주',
  '2': '선행',
  '3': '선입',
  '4': '추입',
};
/** 1200 초과분을 절반으로 본 값(레이스 보정 스탯, domain/goal STAMINA_SOFT_CAP과 같은 규칙) */
const softCap = (v: number | null) => (v == null || v <= 1200 ? v : 1200 + (v - 1200) / 2);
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

type Options = Parameters<typeof goalScore>[3];
const classify = (factors: [string, number][]) =>
  factors.map((([n, s], i) =>
    classifyFactor(
      { id: `${i}`, name: n, stars: s as FactorStars, reviewed: true, sources: ['예시'] },
      catalog,
      ctx,
    )) as (f: [string, number], i: number) => ReturnType<typeof classifyFactor>);
const scoreOf = (factors: [string, number][], options?: Options) =>
  goalScore(classify(factors), profile, catalog, options);
const results = specs.map(([name, desc, factors]) => ({
  name,
  desc,
  factors,
  score: scoreOf(factors),
}));
/** 사용자 검토 전 값(45/25/15/15, 스킬 기준 상위 4개) — 변경 전후 비교용 */
const BEFORE: Options = {
  weights: { skills: 45, aptitude: 25, stats: 15, unique: 15 },
  tuning: { skillTopN: 4 },
};
/** 각질별 목표·공략 값과 예시 개체 점수(코스 추정 / 공략 / 공략 1200 초과 절반) */
const byPace = PACES.map((pace) => {
  const p = buildGoalProfile({ ...goal, pace }, goalData)!;
  const c = factorContextFromProfile(p);
  const t = guideTargetsFor(cm39Guides, p.goal);
  const stats = t?.stats ?? null;
  const capped = stats
    ? (Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, softCap(v)])) as typeof stats)
    : null;
  const sc = (factors: [string, number][], guideStats: typeof stats) =>
    goalScore(
      factors.map(([n, st], i) =>
        classifyFactor(
          { id: `${i}`, name: n, stars: st as FactorStars, reviewed: true, sources: ['예시'] },
          catalog,
          c,
        ),
      ),
      p,
      catalog,
      { guideStats },
    );
  return {
    pace,
    stats,
    rows: specs.map(([name, , factors]) => ({
      name,
      course: sc(factors, null),
      guide: sc(factors, stats),
      capped: sc(factors, capped),
    })),
  };
});
/** 흰 스킬만 상위 k종 3★인 개체의 스킬 점수 */
const whiteOnly = (k: number, options?: Options) =>
  scoreOf(
    topWhite.slice(0, k).map((n): [string, number] => [n, 3]),
    options,
  ).parts.skills.points;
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

  it('흰 스킬이 많을수록 높고, 검토 전보다 흰 인자 비중이 크다(사용자 검토 3-2·3-3)', () => {
    const ks = [1, 2, 3, 4, 6, 8, 10];
    const pts = ks.map((k) => whiteOnly(k));
    for (let i = 1; i < pts.length; i++) expect(pts[i]!).toBeGreaterThan(pts[i - 1]!);
    // 포화가 늦다: 10종/4종 비가 검토 전보다 크다
    expect(whiteOnly(10) / whiteOnly(4)).toBeGreaterThan(
      whiteOnly(10, BEFORE) / whiteOnly(4, BEFORE),
    );
    // 흰 인자 많은 개체(스킬 몰빵)는 검토 전보다 높다
    const before = scoreOf(specs.find((x) => x[0] === '스킬 몰빵')![2], BEFORE).score;
    expect(byName('스킬 몰빵').score).toBeGreaterThan(before);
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
      `- 점수 = 목표 스킬 ${SCORE_WEIGHTS.skills} + 적성 ${SCORE_WEIGHTS.aptitude} + 능력치 ${SCORE_WEIGHTS.stats} + 고유·시나리오 ${SCORE_WEIGHTS.unique}. 분야마다 \`1 - e^(-ln10·x/기준)\`으로 포화(기준에서 90%)`,
      `- 기준값: 목표 스킬 = 상위 ${SCORE_TUNING.skillTopN}개 score 합 ${profile.skills
        .filter((v) => v.suitable && v.obtainable && v.score > 0)
        .slice(0, SCORE_TUNING.skillTopN)
        .reduce((n, v) => n + v.score, 0)
        .toFixed(
          2,
        )}, 적성 3★, 능력치 3★(가장 중요한 스탯 = ${profile.statProfile.order[0]}), 고유 = 상위 ${SCORE_TUNING.uniqueTopN}개 평균 score`,
      '- 사용자 검토(2026-12-11): 순서 승인, 흰 인자를 더 강하게(가중치 45/25/15/15 → 55/20/15/10), 흰 스킬이 늦게 포화되게(스킬 기준 상위 4개 → 6개)',
      '',
      '| 개체 | 구성 | 점수 | 목표 스킬 | 적성 | 능력치 | 고유·시나리오 | 빠진 적성 |',
      '|---|---|---:|---:|---:|---:|---:|---|',
      ...results.map(
        (r) =>
          `| ${r.name} | ${r.desc} | **${r.score.score}** | ${part(r.score, 'skills')} | ${part(r.score, 'aptitude')} | ${part(r.score, 'stats')} | ${part(r.score, 'unique')} | ${r.score.missingAptitudes.join(', ') || '—'} |`,
      ),
      '',
      '## 변경 전후(사용자 검토 반영)',
      '',
      '| 개체 | 전(45/25/15/15, 상위 4) | 후 | 목표 스킬 전 → 후 |',
      '|---|---:|---:|---:|',
      ...results.map((r) => {
        const b = scoreOf(r.factors, BEFORE);
        return `| ${r.name} | ${b.score} | **${r.score.score}** | ${part(b, 'skills')} → ${part(r.score, 'skills')} |`;
      }),
      '',
      '### 스킬 기준(상위 N개) 측정',
      '',
      `가중치 ${SCORE_WEIGHTS.skills}/${SCORE_WEIGHTS.aptitude}/${SCORE_WEIGHTS.stats}/${SCORE_WEIGHTS.unique}에서 N만 바꾼 값. 오른쪽은 흰 스킬만 상위 k종 3★인 개체의 목표 스킬 점수(k = 1·4·10)와 10종/4종 비.`,
      '',
      '| N | 균형형 | 스킬 몰빵 | 적성만 | 엉뚱 | 고급 부모 | 흰 1·4·10종 | 10종/4종 |',
      '|---:|---:|---:|---:|---:|---:|---|---:|',
      ...[4, 5, 6, 8, 10, 12, 15, 20].map((n) => {
        const o: Options = { tuning: { skillTopN: n } };
        const sc = (name: string) => scoreOf(specs.find((x) => x[0] === name)![2], o).score;
        const w = [1, 4, 10].map((k) => whiteOnly(k, o));
        const mark = n === SCORE_TUNING.skillTopN ? ' (채택)' : '';
        return `| ${n}${mark} | ${sc('균형형')} | ${sc('스킬 몰빵')} | ${sc('적성만')} | ${sc('엉뚱')} | ${sc('고급 부모')} | ${w.map((x) => x.toFixed(1)).join(' · ')} | ${(w[2]! / w[1]!).toFixed(2)} |`;
      }),
      '',
      '- N을 키우면 많은 흰 스킬의 추가 가치가 커지지만(10종/4종 비 증가) 모든 개체의 스킬 점수 절대값이 줄어든다. N = 20에서는 스킬 몰빵이 적성만보다 낮아져 승인된 순서가 깨진다.',
      '- N = 6: 스킬 몰빵이 검토 전보다 오르고(흰 인자 강화), 10종/4종 비가 1.29 → 1.41로 늘며(포화 지연), 순서는 여유 있게 유지된다.',
      '',
      '## 능력치: 공략 목표 스탯 반영(실제 CM39 공략)',
      '',
      '앱은 목표에 맞는 공략(`guideTargetsFor`)이 목표 스탯을 정했으면 능력치 비중을 그 값으로 정한다(목표 스탯 ÷ 가장 큰 목표 스탯, 화면 이름 "능력치(공략)"). 위 표들은 비교를 위해 코스 추정으로 계산한 값이고, 아래가 앱이 실제로 쓰는 값이다. 같은 예시 개체를 각질만 바꿔 계산했다(인자 이름·별은 같음, 적인자 일치는 각질에 따라 달라짐).',
      '',
      '### 각질별 공략 목표 스탯과 능력치 비중',
      '',
      '| 각질 | 공략 목표(스피드·스태미나·파워·근성·지능) | 비중: 코스 추정 | 비중: 공략 | 비중: 공략, 1200 초과 절반 |',
      '|---|---|---|---|---|',
      ...byPace.map((b) => {
        const w = (s: GoalScore) =>
          (['speed', 'stamina', 'power', 'guts', 'wit'] as const)
            .map((k) => s.statWeights[k].toFixed(2))
            .join(' · ');
        const r0 = b.rows[0]!;
        const target = b.stats
          ? (['speed', 'stamina', 'power', 'guts', 'wit'] as const)
              .map((k) => b.stats![k] ?? '—')
              .join(' · ')
          : '없음';
        return `| ${PACE_LABEL[b.pace]} | ${target} | ${w(r0.course)} | ${w(r0.guide)} | ${w(r0.capped)} |`;
      }),
      '',
      '### 각질별 예시 개체 점수(능력치 / 총점): 코스 추정 → 공략',
      '',
      `| 개체 | ${PACES.map((p) => PACE_LABEL[p]).join(' | ')} |`,
      `|---|${PACES.map(() => '---').join('|')}|`,
      ...specs.map(([name]) => {
        const cells = byPace.map((b) => {
          const r = b.rows.find((x) => x.name === name)!;
          return `${part(r.course, 'stats')} → ${part(r.guide, 'stats')} / ${r.course.score} → **${r.guide.score}**`;
        });
        return `| ${name} | ${cells.join(' | ')} |`;
      }),
      '',
      `- 공략 비중은 표시 스탯 목표 그대로의 비율이다. 1200 초과분을 절반으로 환산하면(레이스 보정 스탯, 온존 계산과 같은 규칙) 1200 이하 스탯(근성 등)의 비중이 커지지만, 예시 개체 총점 차이는 최대 ${Math.max(
        ...byPace.flatMap((b) => b.rows.map((r) => Math.abs(r.capped.score - r.guide.score))),
      )}점이다. 청인자가 올리는 값은 육성 중 표시 스탯이고 공략 목표도 표시 스탯이라 환산하지 않은 비율을 쓴다(결정 기록).`,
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
      '## 남은 일',
      '',
      '- 유전자 = 적인자의 절반, 각성(능력치) = 청인자의 절반, 시나리오 3★ = 고유 기준의 30%는 그대로',
      '',
    ];
    writeFileSync(
      new URL('../../../docs/tasks/T12-score-report.md', import.meta.url),
      lines.join('\n'),
    );
  });
});
