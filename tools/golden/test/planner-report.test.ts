/**
 * T09 완료 기준 3: 실제 개체(인자 평가 FAC 개체)를 넣은 목표 기반 자동 설계 예시 리포트.
 * 실제 데이터로 목표 프로필을 만들고, 보유 75%(id 규칙) + 합성 FAC 개체 3명으로
 * 상성만(현행) / 균형(개체 없음) / 균형(개체 사용) / 스킬 우선(개체 사용)을 비교한다.
 *
 * `PLANNER_REPORT=1 pnpm vitest run tools/golden/test/planner-report.test.ts`로 돌리면
 * docs/tasks/img/T09-report.md에 표를 쓴다.
 */
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EXAMPLES, runExample } from './planner-examples.ts';
import { plannerReport } from './planner-report.ts';

describe('목표 기반 자동 설계 예시(실제 개체 포함)', () => {
  const results = EXAMPLES.map(runExample);
  it('모든 예시에서 설계 결과가 나온다', () => {
    for (const r of results)
      for (const row of r.rows) expect(row.error, `${r.example.title} ${row.label}`).toBeNull();
  });
  it('스킬 우선은 상성만보다 스킬 기대값이 같거나 높고, 적어도 한 예시는 개체를 부모로 쓴다', () => {
    for (const r of results)
      expect(r.rows[3]!.skillRaw!).toBeGreaterThanOrEqual(r.rows[0]!.skillRaw!);
    expect(results.some((r) => r.rows.slice(2).some((row) => row.individuals !== '없음'))).toBe(
      true,
    );
  });
  it.runIf(process.env.PLANNER_REPORT)('리포트 쓰기', () => {
    writeFileSync(
      new URL('../../../docs/tasks/img/T09-report.md', import.meta.url),
      plannerReport(results) + '\n',
    );
  });
});
