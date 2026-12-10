import type { MarginRow } from '@uma/schema/data';
import { numericSort, sid } from '../util';

/** legacy skill-margins.json(코스 1개) → 코스별 파일 구조 */
export function buildMargins(src: any) {
  const courseKey = sid(src.course.id);
  const items: MarginRow[] = src.rows
    .map((r: any) => {
      if (sid(r.courseId) !== courseKey)
        throw new Error(`마신차 행의 코스가 다릅니다: ${r.courseId}`);
      return {
        skillId: sid(r.skillId),
        style: String(r.style) as MarginRow['style'],
        lengths: r.lengths,
        basePointCost: typeof r.basePointCost === 'number' ? r.basePointCost : null,
        lowerSkills: Object.entries<any>(r.lowerSkillPointMap ?? {})
          .map(([step, v]) => ({ step: Number(step), id: sid(v.id), pt: v.pt }))
          .sort((a, b) => a.step - b.step),
      };
    })
    .sort(
      (a: MarginRow, b: MarginRow) =>
        numericSort(a.style, b.style) || numericSort(a.skillId, b.skillId),
    );
  return {
    courseKey,
    scope: src.scope,
    assumptions: { ...src.assumptions },
    coverage: src.coverage.map((c: any) => ({
      style: String(c.style),
      rows: c.rows,
      baseline: c.baseline,
    })),
    items,
    checkedAt: src.checkedAt,
    source: src.source,
  };
}
