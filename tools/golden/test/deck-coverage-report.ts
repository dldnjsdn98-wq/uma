import { DECK_CORE } from '@uma/domain/deck';
import { BEFORE, scenarios, type GuideRow, type Row, type Stat } from './deck-coverage.ts';

/** docs/tasks/img/T07-coverage.md 내용 */
export function coverageReport(rows: Row[], guideRows: GuideRow[]): string {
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
    '목표에 맞는 공략(같은 대회·각질)의 스킬 우선순위가 있으면 그 목록(흰 인자 대상으로 바꾼 것)이 먼저 덱 대상이 되고, 모자란 만큼 목표 점수 순으로 채운다. 칸 = 덱이 덮는 공략 대상 수(16세트 평균).',
    '',
    '| 목표 | 공략 | 공략 대상 | 공략 기준 덱 | 목표 점수 기준 덱 | 상위 10개: 공략 기준 / 목표 점수 기준 |',
    '|---|---|---:|---:|---:|---:|',
    ...guideRows.map(
      (r) =>
        `| ${r.goal} | ${r.guideKey} | ${r.targets} | ${n1(r.withGuide)} | ${n1(r.withScore)} | ${n1(r.top10Guide)} / ${n1(r.top10Score)} |`,
    ),
    '',
  ];
  return lines.join('\n');
}
