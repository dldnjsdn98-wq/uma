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
import { coverageReport } from './deck-coverage-report.ts';
import { measureCover, measureGoals, measureGuides } from './deck-coverage.ts';

describe('목표 핵심 스킬 확보율', () => {
  const rows = measureGoals();

  it('목표마다 목표 기반이 현행 고정 가중치보다 목표 핵심 스킬을 덜 덮지 않는다', () => {
    for (const r of rows) {
      expect(r.after.targets, r.goal).toBeGreaterThan(0);
      expect(r.after.ratio, r.goal).toBeGreaterThanOrEqual(r.fixed.ratio - 1e-9); // 같은 확보율의 평균 부동소수 오차 허용;
    }
  });

  const guideRows = measureGuides();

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

  it('추천 덱은 늘 가장 좋은 덱임을 확인하고, 단순한 탐색보다 핵심을 덜 챙기는 일이 없다', () => {
    const cover = measureCover('2026-12-26');
    expect(cover).toHaveLength(9 * 17);
    for (const c of cover) {
      expect(c.proven, `${c.goal} #${c.owned}`).toBe(true);
      expect(c.found, `${c.goal} #${c.owned}`).toBeGreaterThanOrEqual(c.greedy);
    }
    expect(cover.some((c) => c.found > c.greedy)).toBe(true);
  });

  if (process.env.DECK_REPORT) {
    it('리포트 쓰기', () => {
      writeFileSync(
        new URL('../../../docs/tasks/img/T07-coverage.md', import.meta.url),
        coverageReport(rows, guideRows),
      );
    });
  }
});
