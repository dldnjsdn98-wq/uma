/**
 * 후보 한 줄 상세·수정(SPB-03): 분류·설명, 힌트 Lv, 총비용, 확인·필수·습득, 이름 고르기, 인식 원문.
 */
import { useEffect, useState } from 'preact/hooks';
import { MAX_POINTS, type Candidate, type SkipReason } from '@uma/domain/budget';
import {
  Badge,
  Button,
  Checkbox,
  Collapsible,
  Drawer,
  Field,
  Input,
  Picker,
  Select,
  toast,
  type PickerOption,
} from '@uma/ui';
import { loadDescriptions, type BudgetData } from './data.ts';
import { m } from './messages.ts';
import { chooseSkill, removeRow } from './model.ts';
import { savePlan } from './save.ts';
import { goalEvolutions, goalTriggers } from './state.ts';
import type { BudgetState, StoredRow } from './store.ts';
import { editRow, isRunRow } from './sync-model.ts';
import { CLASS_ICON, GRADE_TONE, parseCost, skillClass } from './view.ts';

/** 스킬 설명(상세 파일은 처음 열 때만 불러온다. 실패하면 설명 없이 둔다) */
function useDescription(skillId: string | null): string | null {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setText(null);
    if (skillId)
      loadDescriptions().then(
        (map) => alive && setText(map.get(skillId) ?? null),
        () => undefined,
      );
    return () => {
      alive = false;
    };
  }, [skillId]);
  return text;
}

const HINT_OPTIONS = [
  { value: '', label: m.detail.hintNone },
  ...[0, 1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `Lv${n}` })),
];

type Patch = (p: Partial<StoredRow>) => void;
/** 연 행이 있는 육성의 계획을 고친다 */
type Edit = (fn: (s: BudgetState) => BudgetState) => Promise<boolean>;

function CostFields({
  row,
  expected,
  patch,
}: {
  row: StoredRow;
  /** 힌트로 계산한 비용(비웠을 때 쓰는 값) */
  expected: number | null;
  patch: Patch;
}) {
  return (
    <div class="spb-grid">
      <Field label={m.detail.hintLv}>
        {(id) => (
          <Select
            id={id}
            value={row.hintLv == null ? '' : String(row.hintLv)}
            options={HINT_OPTIONS}
            onChange={(v) => patch({ hintLv: v === '' ? null : Number(v) })}
          />
        )}
      </Field>
      <Field label={m.detail.cost} help={m.detail.costHelp}>
        {(id) => (
          <Input
            id={id}
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_POINTS}
            placeholder={expected == null ? '' : String(expected)}
            value={row.cost == null ? '' : String(row.cost)}
            onChange={(v) => patch({ cost: parseCost(v) })}
          />
        )}
      </Field>
    </div>
  );
}

/** 힌트로 계산한 비용과 사진에서 읽은 비용 대조 */
function CostCompare({ row, candidate }: { row: StoredRow; candidate: Candidate }) {
  return (
    <div class="spb-row uma-muted">
      <span>{m.detail.expected(candidate.expectedCost)}</span>
      {row.screenCost != null && <span>{m.detail.screen(row.screenCost)}</span>}
      {row.screenCost != null && (
        <Badge tone={candidate.costStatus === 'mismatch' ? 'warn' : 'neutral'}>
          {m.cost[candidate.costStatus]}
        </Badge>
      )}
      {candidate.costLow != null &&
        candidate.cost != null &&
        candidate.costLow < candidate.cost && <span>{m.detail.unsure(candidate.costLow)}</span>}
    </div>
  );
}

function RowFlags({ row, patch }: { row: StoredRow; patch: Patch }) {
  return (
    <div class="spb-row">
      <Checkbox
        checked={row.reviewed}
        onChange={(reviewed) => patch({ reviewed })}
        label={m.detail.reviewed}
      />
      <Checkbox
        checked={row.required}
        onChange={(required) => patch({ required, requiredByUser: true })}
        label={m.detail.required}
      />
      <Checkbox checked={row.owned} onChange={(owned) => patch({ owned })} label={m.detail.owned} />
    </div>
  );
}

/** 이름(스킬) 고르기. 같은 이름이 여럿이면 그 후보만 보인다 */
function SkillChoice({
  row,
  edit,
  data,
  options,
}: {
  row: StoredRow;
  edit: Edit;
  data: BudgetData;
  options: readonly PickerOption[];
}) {
  const ambiguous = row.options.length > 1;
  return (
    <Collapsible title={m.detail.choose} defaultOpen={!row.skillId}>
      <Picker
        label={m.detail.chooseLabel}
        mode="inline"
        limit={50}
        value={row.skillId}
        options={ambiguous ? options.filter((o) => row.options.includes(o.value)) : options}
        onChange={(id) => {
          const s = data.index.byId(id);
          if (s) void edit((st) => chooseSkill(st, row.key, s));
        }}
      />
    </Collapsible>
  );
}

export function RowDrawer({
  row,
  run,
  candidate,
  skip,
  data,
  skillOptions,
  onClose,
}: {
  row: StoredRow | null;
  /** 이 행이 어느 육성의 계획에 있는지(잇지 않았으면 null) */
  run: string | null;
  candidate: Candidate | null;
  /** 계산했지만 고르지 않은 까닭 */
  skip: SkipReason | null;
  data: BudgetData;
  skillOptions: readonly PickerOption[];
  onClose: () => void;
}) {
  const key = row?.key ?? '';
  const edit: Edit = (fn) => savePlan(fn, run, isRunRow(key));
  const patch: Patch = (p) => void edit((s) => editRow(s, key, p));
  const description = useDescription(row?.skillId ?? null);
  const skill = row?.skillId ? data.index.byId(row.skillId) : undefined;
  const cls = skillClass(skill, candidate);
  const trigger = row?.skillId ? goalTriggers.value.get(row.skillId) : undefined;
  const evolution = row?.skillId ? goalEvolutions.value.get(row.skillId) : undefined;
  const nameOf = (id: string) => data.index.byId(id)?.name ?? id;
  return (
    <Drawer
      open={!!row}
      onClose={onClose}
      title={row?.name ?? ''}
      docked
      titleExtra={
        candidate?.grade && (
          <Badge tone={GRADE_TONE[candidate.grade]}>{m.grades[candidate.grade]}</Badge>
        )
      }
      footer={
        <Button
          variant="danger"
          icon="trash"
          onClick={() => {
            onClose();
            void edit((s) => removeRow(s, key)).then((ok) => ok && toast.success(m.detail.removed));
          }}
        >
          {m.detail.remove}
        </Button>
      }
    >
      {row && (
        <div class="spb-stack">
          {skill && (
            <div class="spb-row">
              <Badge icon={CLASS_ICON[cls]}>{m.classes[cls]}</Badge>
            </div>
          )}
          {description && <p class="uma-muted spb-desc">{description}</p>}
          {candidate?.reason && (
            <Badge tone="warn" icon="warning">
              {m.reasonText(candidate.reason)}
            </Badge>
          )}
          {skip && <Badge>{m.skip(skip, nameOf)}</Badge>}
          <div class="spb-row">
            <span class="uma-strong">{m.detail.value(candidate?.value ?? null)}</span>
            <span class="uma-muted">{m.detail.ratio(candidate?.referenceRatio ?? null)}</span>
          </div>
          <CostFields row={row} expected={candidate?.expectedCost ?? null} patch={patch} />
          {candidate && <CostCompare row={row} candidate={candidate} />}
          <RowFlags row={row} patch={patch} />
          {trigger && <p class="uma-muted spb-desc">{m.trigger.detail(trigger)}</p>}
          {evolution && (
            <p class="uma-muted spb-desc">{m.trigger.evolutionDetail(nameOf(evolution))}</p>
          )}
          <SkillChoice row={row} edit={edit} data={data} options={skillOptions} />
          {row.raw && (
            <Collapsible title={m.detail.raw}>
              <pre class="spb-raw">{row.raw}</pre>
            </Collapsible>
          )}
        </div>
      )}
    </Drawer>
  );
}
