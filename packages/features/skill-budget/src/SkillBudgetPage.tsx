/**
 * 스킬 구입(SPB): 보유 Pt·할인·균형 → 추천 구입 목록(왜 골랐는지)·남는 Pt·균형 경고.
 * 전체 후보 표와 계산 근거는 접어 둔다(docs/05 8장).
 */
import { useSignal } from '@preact/signals';
import { useMemo } from 'preact/hooks';
import type { FeaturePageProps } from '@uma/schema';
import { useLoad } from '@uma/runtime';
import {
  Button,
  Dialog,
  EmptyState,
  Field,
  PageHeader,
  Picker,
  Skeleton,
  toast,
  type PickerOption,
} from '@uma/ui';
import { AllCandidates, PickTable } from './BudgetTables.tsx';
import { loadData, requestGuides, type BudgetData } from './data.ts';
import { GoalLine } from './GoalLine.tsx';
import { ImportDrawer } from './ImportDrawer.tsx';
import { m } from './messages.ts';
import { addSkill, isPurchasable, newRowKey, resetState, type SkillInfo } from './model.ts';
import { MoreMenu } from './MoreMenu.tsx';
import { RowDrawer } from './RowDrawer.tsx';
import { save } from './save.ts';
import { Settings } from './Settings.tsx';
import { budgetRows, budgetState, currentPlan, goalTriggers, guideTargets } from './state.ts';
import { Basis, Summary } from './Summary.tsx';
import { pickRows } from './view.ts';
import './skill-budget.css';

/** 스킬 데이터를 읽는다. 지난번 공략 읽기가 실패했으면 화면을 열 때 공략도 다시 읽는다 */
const loadPage = () => {
  requestGuides();
  return loadData();
};

function AddSkill({ data, options }: { data: BudgetData; options: readonly PickerOption[] }) {
  const add = async (skill: SkillInfo) => {
    const key = newRowKey();
    // 저장된 최신 값에 더한다. 다른 탭이 같은 스킬을 먼저 넣었으면 그대로 둔다
    if (!(await save((s) => addSkill(s, skill, key) ?? s))) return;
    const added = budgetState.value.value.rows.some((r) => r.key === key);
    if (added) toast.success(m.candidates.added(skill.name));
    else toast.error(m.candidates.duplicate);
  };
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
            if (addSkill(budgetState.value.value, skill)) void add(skill);
            else toast.error(m.candidates.duplicate);
          }}
        />
      )}
    </Field>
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
  const rows = budgetRows.value;
  const plan = currentPlan.value;

  const skillOptions = useMemo<PickerOption[]>(
    () =>
      data
        ? data.index.all
            .filter(isPurchasable)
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

  const picks = pickRows(plan, guideTargets.value?.prioritizedSkillIds, goalTriggers.value);
  const selRow = rows.find((r) => r.key === selected.value) ?? null;
  const selCandidate = plan?.candidates.find((c) => c.key === selected.value) ?? null;

  return (
    <div class="spb-page">
      {header}
      <GoalLine />
      <Settings />
      <AddSkill data={data} options={skillOptions} />
      {rows.length === 0 ? (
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
            rows={rows}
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
