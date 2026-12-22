/**
 * 인자 도감(SKL-05)의 행과 표시 문장(순수). 테스트는 model.test.ts, screens.test.tsx.
 */
import { normalizeText } from '@uma/core';
import type { FactorDetail } from '@uma/schema/data';

export interface FactorRow extends FactorDetail {
  key: string;
  searchKey: string;
}

/** 인자 이름과 연결된 스킬 이름으로 찾을 수 있게 행으로 만든다 */
export function factorRows(
  items: readonly FactorDetail[],
  skillName: (id: string) => string | undefined,
): FactorRow[] {
  return items.map((x, i) => ({
    ...x,
    key: `${x.id ?? 'n'}-${i}`,
    searchKey: normalizeText(
      [x.name, x.hintSkillName ?? '', ...x.hintSkillIds.map((id) => skillName(id) ?? '')].join(' '),
    ),
  }));
}

export interface FactorFilters {
  query: string;
  /** 'all' 또는 인자 분류 */
  category: string;
  includeUnlocalized: boolean;
}

export function filterFactors(rows: readonly FactorRow[], f: FactorFilters): FactorRow[] {
  const q = normalizeText(f.query);
  return rows.filter(
    (r) =>
      (f.includeUnlocalized || r.localized) &&
      (f.category === 'all' || r.category === f.category) &&
      (!q || r.searchKey.includes(q)),
  );
}

const STAT_NAMES: Record<number, string> = {
  1: '스피드',
  2: '스태미나',
  3: '파워',
  4: '근성',
  5: '지능',
  6: '스킬 Pt',
  7: '무작위 능력치',
  61: '스피드 상한',
  62: '스태미나 상한',
  63: '파워 상한',
  64: '근성 상한',
  65: '지능 상한',
};
const APTITUDES: Record<number, string> = {
  11: '잔디',
  12: '더트',
  21: '도주',
  22: '선행',
  23: '선입',
  24: '추입',
  31: '단거리',
  32: '마일',
  33: '중거리',
  34: '장거리',
};

/** 인자 효과 원본 → 문장(별 수별 후보 값, 확률 아님) */
export function factorEffectLines(
  effects: readonly { type: number; value1: readonly number[]; value2: readonly number[] }[],
  skillName: (id: string) => string | undefined,
): string[] {
  return effects.map((e) => {
    const values = [...new Set(e.value1)];
    if (STAT_NAMES[e.type]) return `${STAT_NAMES[e.type]} +${values.join(', ')}`;
    if (APTITUDES[e.type]) return `${APTITUDES[e.type]} 적성 +${values.join(', ')}단계`;
    if (e.type === 41 || e.type === 51) {
      const names = values.map((id) => skillName(String(id)) ?? `스킬 ${id}`);
      return `${names.join(', ')} 힌트 Lv ${[...new Set(e.value2)].join(', ')}`;
    }
    return `특수 효과 ${e.type}(${values.join(', ')})`;
  });
}

/** 인자 데이터의 분류 → 인자 색(정보 색) */
export function factorColor(f: {
  kind: string | null;
  category: string;
}): 'blue' | 'red' | 'green' | 'white' | undefined {
  if (f.kind === 'blue') return 'blue';
  if (f.kind === 'pink') return 'red';
  if (f.kind === 'skill') return 'white';
  if (f.category === '녹인자') return 'green';
  return undefined;
}
