import { useMemo, useState } from 'preact/hooks';
import { normalizeText } from '@uma/core';
import { FACTOR_CATEGORIES, type FactorCategory } from '@uma/schema/factors';
import {
  FACTOR_CATEGORY_LABELS,
  type ClassifiedFactor,
  type FactorOrigin,
} from '@uma/domain/factors';
import { Button, Chip, ChipGroup, SearchInput } from '@uma/ui';
import { m } from './messages.ts';
import { ORIGIN_FILTERS, originFiltersOf, type OriginFilter } from './origin/model.ts';
import { om } from './origin/messages.ts';
import { FactorChip } from './view.tsx';

const ORDER: Record<string, number> = { stat: 0, aptitude: 1, unique: 2 };

/** 영수증 정렬(FAC-05): 색 분류(청 → 적 → 녹 → 그 외) → 사진 읽기 순서 */
function receiptOrder(rows: readonly ClassifiedFactor[]): ClassifiedFactor[] {
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      const ca = ORDER[a.r.category] ?? 3;
      const cb = ORDER[b.r.category] ?? 3;
      if (ca !== cb) return ca - cb;
      const p = a.r.position;
      const q = b.r.position;
      if (p && q) return p.image - q.image || p.row - q.row || p.column - q.column;
      return a.i - b.i;
    })
    .map((x) => x.r);
}

/** 인자 칩 격자: 검색, 분류 필터, 추가. origins를 주면 출처 배지와 출처별 보기를 켠다(개체 화면만, FAC-12) */
export function FactorGrid({
  rows,
  origins,
  disabled,
  onEdit,
  onAdd,
}: {
  rows: readonly ClassifiedFactor[];
  /** 줄 id → 출처. 출처를 따지지 않는 인자는 없다 */
  origins?: ReadonlyMap<string, FactorOrigin> | null;
  disabled?: boolean;
  onEdit: (id: string) => void;
  onAdd: () => void;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FactorCategory | 'all'>('all');
  const [from, setFrom] = useState<OriginFilter | 'all'>('all');
  const present = useMemo(
    () => FACTOR_CATEGORIES.filter((c) => rows.some((r) => r.category === c)),
    [rows],
  );
  const filtersOf = (r: ClassifiedFactor) => originFiltersOf(origins?.get(r.id));
  const sources = ORIGIN_FILTERS.map((k) => ({
    key: k,
    count: rows.filter((r) => filtersOf(r).includes(k)).length,
  })).filter((s) => s.count > 0);
  // 고른 출처가 사라졌으면(키운 정보를 바꿈) 전체를 보인다
  const source = sources.some((s) => s.key === from) ? from : 'all';
  const q = normalizeText(query);
  const shown = receiptOrder(rows).filter(
    (r) =>
      (filter === 'all' || r.category === filter) &&
      (source === 'all' || filtersOf(r).includes(source)) &&
      (!q || normalizeText(r.name).includes(q)),
  );
  return (
    <div class="factors-stack">
      <div class="factors-row factors-row--spread">
        <h2 class="uma-heading factors-h">
          {m.factors.title} <span class="uma-muted">{rows.length}</span>
        </h2>
        <div class="factors-row">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={m.factors.search}
            label={m.factors.search}
          />
          <Button size="sm" icon="plus" disabled={disabled} onClick={onAdd}>
            {m.factors.add}
          </Button>
        </div>
      </div>
      {present.length > 1 && (
        <ChipGroup label={m.chip.category}>
          <Chip selected={filter === 'all'} onClick={() => setFilter('all')}>
            {m.factors.all}
          </Chip>
          {present.map((c) => (
            <Chip
              key={c}
              selected={filter === c}
              count={rows.filter((r) => r.category === c).length}
              onClick={() => setFilter(filter === c ? 'all' : c)}
            >
              {FACTOR_CATEGORY_LABELS[c]}
            </Chip>
          ))}
        </ChipGroup>
      )}
      {sources.length > 0 && (
        <ChipGroup label={om.origin}>
          <Chip selected={source === 'all'} onClick={() => setFrom('all')}>
            {om.allOrigins}
          </Chip>
          {sources.map((s) => (
            <Chip
              key={s.key}
              selected={source === s.key}
              count={s.count}
              onClick={() => setFrom(source === s.key ? 'all' : s.key)}
            >
              {om.kinds[s.key]}
            </Chip>
          ))}
        </ChipGroup>
      )}
      {shown.length ? (
        <div class="factors-grid">
          {shown.map((r) => (
            <FactorChip
              key={r.id}
              row={r}
              origin={filtersOf(r)
                .map((k) => om.badge[k])
                .join('·')}
              onClick={disabled ? undefined : () => onEdit(r.id)}
            />
          ))}
        </div>
      ) : (
        <p class="uma-muted">{m.factors.empty}</p>
      )}
    </div>
  );
}
