import { useState } from 'preact/hooks';
import { navigate } from '@uma/runtime';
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
  type FactorCatalogEntry,
} from '@uma/domain/factors';
import { Button, Checkbox, Dialog, Field, Input, Select } from '@uma/ui';
import { removeEntry, updateEntry } from './editor.ts';
import { m } from './messages.ts';
import { om } from './origin/messages.ts';

/** 분류 근거에서 주소(URL)를 빼고 설명만 남긴다(출처 링크는 인자 도감에서 본다) */
export function evidenceText(evidence: string): string {
  return evidence
    .split(/\s*(?:·|\+)\s*/)
    .map((p) => p.trim())
    .filter((p) => p && !/^https?:\/\//.test(p))
    .join(' · ');
}

type StarValue = '0' | '1' | '2' | '3';
type CategoryValue = FactorCategory | 'auto';

/** 칩 수정(FAC-05): 이름(자동완성)·별·분류·확인, 판정 근거, 인식 원문, 삭제 */
export function ChipEditDialog({
  row,
  classified,
  catalog,
  origin,
  onClose,
  onChange,
}: {
  row: FactorEntry;
  classified: ClassifiedFactor | null;
  catalog: FactorCatalog;
  /** 얻을 수 있는 길(FAC-12). 개체 화면에서 키운 정보가 있을 때만 */
  origin?: string;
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
  const known = classified?.known ?? catalog.get(name);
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
        {origin && (
          <p class="uma-muted">
            {om.origin}: {origin}
          </p>
        )}
        {known && <KnownInfo known={known} userCategory={classified?.customCategory === true} />}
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

/** 분류 사유·도감 정보(FAC-05): 사전 근거, 효과, 획득 참고 */
function KnownInfo({
  known,
  userCategory,
}: {
  known: FactorCatalogEntry;
  /** 분류를 직접 골랐으면 사전 근거 대신 그렇게 적는다 */
  userCategory: boolean;
}) {
  const evidence = evidenceText(known.evidence);
  const effect = describeFactorEffect(known);
  return (
    <div class="factors-info">
      {evidence && (
        <p class="uma-muted">
          {m.chip.evidence}: {userCategory ? m.chip.userCategory : evidence}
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
}
