/**
 * 목표 적합 점수 예시(T12 완료 기준 3). 실제 데이터로 cm39(한신 잔디 2200, 확정) 선행 목표를 만들고
 * 성격이 다른 예시 개체 다섯의 점수·분야별 점수를 비교한다.
 * `FACTORS_SCORE_REPORT=1`이면 docs/tasks/T12-score-report.md를 쓴다(사용자 확인용).
 */
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BEFORE, results, scoreOf, specs, topWhite, whiteOnly } from './factor-score-examples.ts';
import { scoreReport } from './factor-score-report.ts';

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
    writeFileSync(
      new URL('../../../docs/tasks/T12-score-report.md', import.meta.url),
      scoreReport(),
    );
  });
});
