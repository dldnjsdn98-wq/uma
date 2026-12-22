/**
 * 스킬 구입(SPB): 보유 Pt·할인·균형 → 추천 구입 목록(왜 골랐는지)·남는 Pt·균형 경고.
 * 전체 후보 표와 계산 근거는 접어 둔다(docs/05 8장).
 */
import { useSignal } from '@preact/signals';
import { useMemo } from 'preact/hooks';
import type { BudgetPlan } from '@uma/domain/budget';
import type { FeaturePageProps } from '@uma/schema';
import { useLoad } from '@uma/runtime';
import {
  Button,
  Collapsible,
  Dialog,
  EmptyState,
  Field,
  PageHeader,
  Picker,
  Skeleton,
  toast,
  type PickerOption,
} from '@uma/ui';
import { CandidateTable, PickTable } from './BudgetTables.tsx';
import { loadData, requestGuides, type BudgetData } from './data.ts';
import { ImportDrawer } from './ImportDrawer.tsx';
import { m } from './messages.ts';
import { addSkill, resetState } from './model.ts';
import { MoreMenu } from './MoreMenu.tsx';
import { RowDrawer } from './RowDrawer.tsx';
import { save } from './save.ts';
import { Settings } from './Settings.tsx';
import { budgetState, currentPlan, guideTargets } from './state.ts';
import type { StoredRow } from './store.ts';
import { Basis, GoalLine, Summary } from './Summary.tsx';
import { candidateRows, excludedGroups, pickRows } from './view.ts';
import './skill-budget.css';

/** 스킬 데이터를 읽는다. 지난번 공략 읽기가 실패했으면 화면을 열 때 공략도 다시 읽는다 */
const loadPage = () => {
  requestGuides();
  return loadData();
};

function AddSkill({ data, options }: { data: BudgetData; options: readonly PickerOption[] }) {
  return (
    <Field label={m.candidates.add}>
      {() => (
        <Picker
          label={m.candidates.addLabel}
          placeholder={m.candidates.addPlaceholder}
          mode="popover"
          limit={50}
          value={null}
          options={options}
          onChange={(id) => {
            const skill = data.index.byId(id);
            if (!skill) return;
            const next = addSkill(budgetState.value.value, skill);
            if (!next) {
              toast.error(m.candidates.duplicate);
              return;
            }
            void save(() => next).then((ok) => ok && toast.success(m.candidates.added(skill.name)));
          }}
        />
      )}
    </Field>
  );
}

/** 전체 후보(접어 둠): 계산 제외 사유와 후보 표 */
function AllCandidates({
  data,
  rows,
  plan,
  selected,
  onSelect,
}: {
  data: BudgetData;
  rows: readonly StoredRow[];
  plan: BudgetPlan | null;
  selected: string | null;
  onSelect: (key: string) => void;
}) {
  const excluded = plan?.candidates.filter((c) => c.reason != null).length ?? 0;
  const excludedList = excludedGroups(plan);
  return (
    <Collapsible title={m.candidates.title(rows.length)}>
      <div class="spb-stack">
        <div class="spb-row spb-row--spread">
          <span class="uma-muted">{m.candidates.excluded(excluded)}</span>
        </div>
        {excludedList.length > 0 && (
          <ul class="spb-list uma-muted" aria-label={m.basis.excluded}>
            {excludedList.map((g) => (
              <li key={g.reason}>
                {m.reasonText(g.reason)}: {g.names.join(', ')}
              </li>
            ))}
          </ul>
        )}
        <CandidateTable
          data={data}
          rows={candidateRows(rows, plan)}
          selected={selected}
          onSelect={onSelect}
        />
      </div>
    </Collapsible>
  );
}

function ResetDialog({
  open,
  onClose,
  onReset,
}: {
  open: boolean;
  onClose: () => void;
  /** 비우기 직전(열린 상세를 닫는다) */
  onReset: () => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={m.reset}
      footer={
        <>
          <Button onClick={onClose}>{m.cancel}</Button>
          <Button
            variant="danger"
            onClick={() => {
              onClose();
              onReset();
              void save(resetState).then((ok) => ok && toast.success(m.resetDone));
            }}
          >
            {m.reset}
          </Button>
        </>
      }
    >
      <p>{m.resetConfirm}</p>
    </Dialog>
  );
}

export default function SkillBudgetPage(_: FeaturePageProps) {
  const { data, error, retry } = useLoad(loadPage);
  const importOpen = useSignal(false);
  const resetOpen = useSignal(false);
  const selected = useSignal<string | null>(null);
  const s = budgetState.value.value;
  const plan = currentPlan.value;

  const skillOptions = useMemo<PickerOption[]>(
    () =>
      data
        ? data.index.all
            .filter((x) => x.cost != null)
            .map((x) => ({ value: x.id, label: x.name, keywords: [x.id] }))
        : [],
    [data],
  );

  const header = (
    <PageHeader
      title={m.title}
      actions={
        <>
          <Button
            variant="primary"
            icon="import"
            disabled={!data}
            onClick={() => (importOpen.value = true)}
          >
            {m.import.open}
          </Button>
          {data && <MoreMenu data={data} onReset={() => (resetOpen.value = true)} />}
        </>
      }
    />
  );

  if (error)
    return (
      <div class="spb-page">
        {header}
        <EmptyState
          icon="warning"
          title={m.loadFailed}
          action={<Button onClick={retry}>{m.retry}</Button>}
        />
      </div>
    );
  if (!data)
    return (
      <div class="spb-page">
        {header}
        <Skeleton height="12rem" />
      </div>
    );

  const picks = pickRows(plan, guideTargets.value?.prioritizedSkillIds);
  const selRow = s.rows.find((r) => r.key === selected.value) ?? null;
  const selCandidate = plan?.candidates.find((c) => c.key === selected.value) ?? null;

  return (
    <div class="spb-page">
      {header}
      <GoalLine />
      <Settings />
      <AddSkill data={data} options={skillOptions} />
      {s.rows.length === 0 ? (
        <EmptyState
          icon="coins"
          title={m.result.emptyNoRows}
          action={
            <Button variant="primary" icon="import" onClick={() => (importOpen.value = true)}>
              {m.import.open}
            </Button>
          }
        />
      ) : (
        <>
          <Summary />
          <PickTable rows={picks} onSelect={(k) => (selected.value = k)} />
          <AllCandidates
            data={data}
            rows={s.rows}
            plan={plan}
            selected={selected.value}
            onSelect={(k) => (selected.value = k)}
          />
          <Basis />
        </>
      )}
      <ImportDrawer
        open={importOpen.value}
        onClose={() => (importOpen.value = false)}
        data={data}
      />
      <RowDrawer
        row={selRow}
        candidate={selCandidate}
        data={data}
        skillOptions={skillOptions}
        onClose={() => (selected.value = null)}
      />
      <ResetDialog
        open={resetOpen.value}
        onClose={() => (resetOpen.value = false)}
        onReset={() => (selected.value = null)}
      />
    </div>
  );
}
