import { SCORE_TUNING, SCORE_WEIGHTS, type GoalScore } from '@uma/domain/factors';
import {
  BEFORE,
  scoreByPace,
  PACE_LABEL,
  PACES,
  profile,
  results,
  scoreOf,
  specs,
  whiteOnly,
  type Options,
} from './factor-score-examples.ts';

/** docs/tasks/T12-score-report.md 내용(사용자 확인용) */
export function scoreReport(): string {
  const byPace = scoreByPace();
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
  return lines.join('\n');
}
