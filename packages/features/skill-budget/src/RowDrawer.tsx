/**
 * 후보 한 줄 상세·수정(SPB-03): 분류·설명, 힌트 Lv, 총비용, 확인·필수·습득, 이름 고르기, 인식 원문.
 */
import { useEffect, useState } from 'preact/hooks';
import type { Candidate } from '@uma/domain/budget';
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
import { updateState } from './actions.ts';
import { loadDescriptions, type BudgetData } from './data.ts';
import { m } from './messages.ts';
import { chooseSkill, removeRow, updateRow } from './model.ts';
import type { StoredRow } from './store.ts';
import { CLASS_ICON, GRADE_TONE, skillClass } from './view.ts';

/** 저장. 실패하면 알리고 false(그때는 성공 알림을 띄우지 않는다) */
const save = (fn: Parameters<typeof updateState>[0]): Promise<boolean> =>
  updateState(fn).then(
    () => true,
    () => (toast.error(m.saveFailed), false),
  );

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

export function RowDrawer({
  row,
  candidate,
  data,
  skillOptions,
  onClose,
}: {
  row: StoredRow | null;
  candidate: Candidate | null;
  data: BudgetData;
  skillOptions: readonly PickerOption[];
  onClose: () => void;
}) {
  const key = row?.key ?? '';
  const patch = (p: Partial<StoredRow>) => void save((s) => updateRow(s, key, p));
  const ambiguous = row && row.options.length > 1 ? row.options : null;
  const description = useDescription(row?.skillId ?? null);
  const skill = row?.skillId ? data.index.byId(row.skillId) : undefined;
  const cls = skillClass(skill, candidate);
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
            void save((s) => removeRow(s, key)).then((ok) => ok && toast.success(m.detail.removed));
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
          <div class="spb-row">
            <span class="uma-strong">{m.detail.value(candidate?.value ?? null)}</span>
            <span class="uma-muted">{m.detail.ratio(candidate?.referenceRatio ?? null)}</span>
          </div>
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
                  max={20000}
                  placeholder={
                    candidate?.expectedCost == null ? '' : String(candidate.expectedCost)
                  }
                  value={row.cost == null ? '' : String(row.cost)}
                  onChange={(v) => {
                    const n = Number(v);
                    patch({
                      cost:
                        v.trim() === '' || !Number.isInteger(n)
                          ? null
                          : Math.min(20000, Math.max(0, n)),
                    });
                  }}
                />
              )}
            </Field>
          </div>
          {candidate && (
            <div class="spb-row uma-muted">
              <span>{m.detail.expected(candidate.expectedCost)}</span>
              {row.screenCost != null && <span>{m.detail.screen(row.screenCost)}</span>}
              {row.screenCost != null && (
                <Badge tone={candidate.costStatus === 'mismatch' ? 'warn' : 'neutral'}>
                  {m.cost[candidate.costStatus]}
                </Badge>
              )}
            </div>
          )}
          <div class="spb-row">
            <Checkbox
              checked={row.reviewed}
              onChange={(reviewed) => patch({ reviewed })}
              label={m.detail.reviewed}
            />
            <Checkbox
              checked={row.required}
              onChange={(required) => patch({ required })}
              label={m.detail.required}
            />
            <Checkbox
              checked={row.owned}
              onChange={(owned) => patch({ owned })}
              label={m.detail.owned}
            />
          </div>
          <Collapsible title={m.detail.choose} defaultOpen={!row.skillId}>
            <Picker
              label={m.detail.chooseLabel}
              mode="inline"
              limit={50}
              value={row.skillId}
              options={
                ambiguous ? skillOptions.filter((o) => ambiguous.includes(o.value)) : skillOptions
              }
              onChange={(id) => {
                const s = data.index.byId(id);
                if (s) void save((st) => chooseSkill(st, key, s));
              }}
            />
          </Collapsible>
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
