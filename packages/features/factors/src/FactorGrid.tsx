import { useMemo, useState } from 'preact/hooks';
import { normalizeText } from '@uma/core';
import {
  FACTOR_CATEGORIES,
  type FactorCategory,
  type FactorEntry,
  type FactorIndividual,
  type FactorStars,
} from '@uma/schema/factors';
import {
  FACTOR_CATEGORY_LABELS,
  describeFactorEffect,
  describeRowReason,
  type ClassifiedFactor,
  type FactorCatalog,
} from '@uma/domain/factors';
import {
  Button,
  Checkbox,
  Chip,
  ChipGroup,
  Dialog,
  Field,
  Input,
  SearchInput,
  Select,
} from '@uma/ui';
import { navigate } from '@uma/runtime';
import { removeEntry, updateEntry } from './editor.ts';
import { m } from './messages.ts';
import { FactorChip } from './view.tsx';

/** 분류 근거에서 주소(URL)를 빼고 설명만 남긴다(출처 링크는 인자 도감에서 본다) */
export function evidenceText(evidence: string): string {
  return evidence
    .split(/\s*(?:·|\+)\s*/)
    .map((p) => p.trim())
    .filter((p) => p && !/^https?:\/\//.test(p))
    .join(' · ');
}

const ORDER: Record<string, number> = { stat: 0, aptitude: 1, unique: 2 };

/** 영수증 정렬(FAC-05): 색 분류(청 → 적 → 녹 → 그 외) → 사진 읽기 순서 */
export function receiptOrder(rows: readonly ClassifiedFactor[]): ClassifiedFactor[] {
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

/** 인자 칩 격자: 검색, 분류 필터, 추가 */
export function FactorGrid({
  rows,
  disabled,
  onEdit,
  onAdd,
}: {
  rows: readonly ClassifiedFactor[];
  disabled?: boolean;
  onEdit: (id: string) => void;
  onAdd: () => void;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FactorCategory | 'all'>('all');
  const present = useMemo(
    () => FACTOR_CATEGORIES.filter((c) => rows.some((r) => r.category === c)),
    [rows],
  );
  const q = normalizeText(query);
  const shown = receiptOrder(rows).filter(
    (r) => (filter === 'all' || r.category === filter) && (!q || normalizeText(r.name).includes(q)),
  );
  return (
    <div class="factors-stack">
      <div class="factors-row factors-row--spread">
        <strong>
          {m.factors.title} <span class="uma-muted">{rows.length}</span>
        </strong>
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
      {shown.length ? (
        <div class="factors-grid">
          {shown.map((r) => (
            <FactorChip key={r.id} row={r} onClick={disabled ? undefined : () => onEdit(r.id)} />
          ))}
        </div>
      ) : (
        <p class="uma-muted">{m.factors.empty}</p>
      )}
    </div>
  );
}

type StarValue = '0' | '1' | '2' | '3';
type CategoryValue = FactorCategory | 'auto';

/** 칩 수정(FAC-05): 이름(자동완성)·별·분류·확인, 판정 근거, 인식 원문, 삭제 */
export function ChipEditDialog({
  row,
  classified,
  catalog,
  onClose,
  onChange,
}: {
  row: FactorEntry;
  classified: ClassifiedFactor | null;
  catalog: FactorCatalog;
  onClose: () => void;
  onChange: (next: (ind: FactorIndividual) => FactorIndividual) => void;
}) {
  const [name, setName] = useState(row.name);
  const [stars, setStars] = useState<StarValue>(String(row.stars ?? 0) as StarValue);
  const [category, setCategory] = useState<CategoryValue>(row.category ?? 'auto');
  const [reviewed, setReviewed] = useState(row.reviewed);
  const auto =
    classified && !classified.customCategory
      ? FACTOR_CATEGORY_LABELS[classified.category]
      : FACTOR_CATEGORY_LABELS[catalog.get(name)?.category ?? 'unclassified'];
  const apply = () => {
    onChange((ind) =>
      updateEntry(ind, row.id, {
        name,
        stars: stars === '0' ? null : (Number(stars) as FactorStars),
        reviewed,
        ...(category === 'auto' ? { autoCategory: row.category !== undefined } : { category }),
      }),
    );
    onClose();
  };
  const remove = () => {
    onChange((ind) => removeEntry(ind, row.id));
    onClose();
  };
  const listId = 'factors-names';
  return (
    <Dialog
      open
      onClose={onClose}
      title={m.chip.title}
      footer={
        <>
          <Button variant="danger" icon="trash" onClick={remove}>
            {m.chip.remove}
          </Button>
          <Button variant="primary" onClick={apply}>
            {m.chip.apply}
          </Button>
        </>
      }
    >
      <div class="factors-stack">
        <Field label={m.chip.name}>
          {(id) => <Input id={id} list={listId} value={name} maxLength={200} onChange={setName} />}
        </Field>
        <datalist id={listId}>
          {catalog.names().map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <div class="factors-row">
          <Select<StarValue>
            label={m.chip.stars}
            value={stars}
            onChange={setStars}
            options={[
              { value: '0', label: m.chip.starsUnknown },
              { value: '1', label: '★' },
              { value: '2', label: '★★' },
              { value: '3', label: '★★★' },
            ]}
          />
          <Select<CategoryValue>
            label={m.chip.category}
            value={category}
            onChange={setCategory}
            options={[
              { value: 'auto', label: m.chip.categoryAuto(auto) },
              ...FACTOR_CATEGORIES.filter((c) => c !== 'unclassified').map((c) => ({
                value: c,
                label: FACTOR_CATEGORY_LABELS[c],
              })),
            ]}
          />
        </div>
        <Checkbox checked={reviewed} onChange={setReviewed} label={m.chip.reviewed} />
        {row.conflict && row.variants && (
          <p class="uma-muted">
            {m.chip.conflict(row.variants.map((v) => (v == null ? '?' : `${v}★`)).join(' / '))}
          </p>
        )}
        {classified && (
          <p class="uma-muted">
            {m.chip.reason}: {describeRowReason(classified.reason)}
          </p>
        )}
        {(() => {
          // 분류 사유·도감 정보(FAC-05): 사전 근거, 효과, 획득 참고
          const known = classified?.known ?? catalog.get(name);
          if (!known) return null;
          const effect = describeFactorEffect(known);
          return (
            <div class="factors-info">
              {evidenceText(known.evidence) && (
                <p class="uma-muted">
                  {m.chip.evidence}:{' '}
                  {classified?.customCategory ? m.chip.userCategory : evidenceText(known.evidence)}
                </p>
              )}
              {effect && (
                <p class="uma-muted">
                  {m.chip.effect}: {effect}
                </p>
              )}
              {known.conditionHint && (
                <p class="uma-muted">
                  {m.chip.conditionHint}: {known.conditionHint}
                </p>
              )}
              <div>
                <Button size="sm" variant="ghost" onClick={() => navigate('/skills/factors')}>
                  {m.chip.encyclopedia}
                </Button>
              </div>
            </div>
          );
        })()}
        {(row.raw || row.nameMethod) && (
          <p class="uma-muted">
            {row.nameMethod ? `${m.chip.nameMethod[row.nameMethod]} · ` : ''}
            {row.raw ? `${m.chip.raw}: ${row.raw}` : ''}
          </p>
        )}
      </div>
    </Dialog>
  );
}
