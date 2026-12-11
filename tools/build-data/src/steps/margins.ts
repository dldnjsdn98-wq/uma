import type { MarginRow } from '@uma/schema/data';
import type { UtoolsMarginsSource } from '../collect/utools-margins';
import { numericSort } from '../util';

/** 마신 값 소수 자릿수(0.0001마신 ≈ 0.25mm, 표시는 소수 1~2자리) */
const LENGTH_DIGITS = 4;
const roundTo = (n: number, d: number) => {
  const f = 10 ** d;
  return Math.round(n * f) / f;
};

export const MARGINS_SCOPE =
  '일본 u-tools의 코스·각질별 기본 가정 참고치. 한섭 스탯·패치·날씨·계절·출전 구성의 완전 일치를 보장하지 않음.';
export const MARGINS_ASSUMPTIONS = {
  stats: '페이지에 세부 스탯 미제공',
  season: null,
  weather: null,
  condition: null,
  unit: '마신',
  aggregation: '개별 스킬 참고값 · 단순 합산 금지',
};

/** sources/utools-margins/{courseKey}.json → margins/{courseKey}.json 본문 */
export function buildMargins(src: UtoolsMarginsSource) {
  const items: MarginRow[] = src.styles
    .flatMap((s) =>
      s.rows.map(([skillId, lengths, cost, lower]): MarginRow => ({
        skillId,
        style: s.style as MarginRow['style'],
        lengths: roundTo(lengths, LENGTH_DIGITS),
        basePointCost: cost,
        lowerSkills: lower.map(([step, id, pt]) => ({ step, id, pt })),
      })),
    )
    .sort((a, b) => numericSort(a.style, b.style) || numericSort(a.skillId, b.skillId));
  return {
    courseKey: src.courseKey,
    scope: MARGINS_SCOPE,
    assumptions: { ...MARGINS_ASSUMPTIONS },
    coverage: src.styles.map((s) => ({
      style: s.style as MarginRow['style'],
      rows: s.rows.length,
      baseline: s.baseline,
    })),
    items,
    checkedAt: src.checkedAt,
    source: src.source,
  };
}
