import { APTITUDE_NAMES } from '@uma/domain/grades';
import type { runExample } from './planner-examples.ts';

/** docs/tasks/img/T09-report.md 내용 */
export function plannerReport(results: ReturnType<typeof runExample>[]): string {
  return [
    '# T09 목표 기반 자동 설계 예시(실제 개체 포함)',
    '',
    '`PLANNER_REPORT=1 pnpm vitest run tools/golden/test/planner-report.test.ts`로 다시 만든다. 빠른 탐색(빔 40·검증 300) 결과다.',
    '보유는 카드 목록 4장 중 3장(id 순 규칙), 실제 개체는 합성(인자 사전 정식명, 개인 데이터 아님)이다.',
    '합계 = 스킬×wS + 적인자×wR − 새 육성×wN(상성만은 상성). 스킬 = 목표 가치 × 확보 확률(상성 배율 반영) 기대값을 도달 가능 상한(목표마다 후보 풀 최대 단일 출처 확률) 대비로(상한 대비), 원래 값 = 전체 목표 가치 대비. 확률은 추정치(한섭 미검증).',
    '',
    ...results.flatMap((r) => [
      `## ${r.example.title}`,
      '',
      `- 남길 적인자: ${APTITUDE_NAMES[r.output]} 3★, 목표 스킬 ${r.targets.length}개(${r.targets
        .slice(0, 6)
        .map((t) => t.name)
        .join(', ')} …)`,
      `- 실제 개체: ${r.individuals.map((i) => `${i.name}(${i.factors.map((f) => `${APTITUDE_NAMES[f.type]}${f.stars}★`).join(' ')}, 흰 인자 ${Object.keys(i.skills).length})`).join(' / ')}`,
      '',
      '| 설정 | 합계 | 상성 | 스킬(상한 대비) | 스킬(원래 값) | 적인자 | 새 육성 | 쓴 개체 | 덱으로 챙길 스킬 | 부모·조부모 |',
      '|---|---:|---:|---:|---:|---:|---:|---|---|---|',
      ...r.rows.map(
        (x) =>
          `| ${x.label} | ${x.total ?? '—'} | ${x.affinity ?? '—'} | ${x.skill ?? '—'}% | ${x.skillRaw ?? '—'}% | ${x.red ?? '—'}% | ${x.newTrainings ?? '—'} | ${x.individuals} | ${x.undeliverable} | ${x.top} |`,
      ),
      '',
    ]),
  ].join('\n');
}
