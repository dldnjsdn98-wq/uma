/**
 * 스킬 구입(SPB): 지금 Pt로 무엇을 사면 되는지를 제목이 말하고, 보유 Pt 아래에 살 스킬이 온다.
 * 스킬 추가, 전체 후보, 할인과 균형, 계산 근거는 그 아래 행이다(docs/05 4·8장).
 */
import { useSignal } from '@preact/signals';
import { useMemo } from 'preact/hooks';
import { goalProfileStatus } from '@uma/feature-goal/selectors';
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
import { budgetData, loadData, requestGuides, type BudgetData } from './data.ts';
import { GoalLine } from './GoalLine.tsx';
import { ImportDrawer } from './ImportDrawer.tsx';
import { m } from './messages.ts';
import { addSkill, isPurchasable, newRowKey, resetState, type SkillInfo } from './model.ts';
import { MoreMenu } from './MoreMenu.tsx';
import { RowDrawer } from './RowDrawer.tsx';
import { savePlan } from './save.ts';
import { Conditions, PointsField } from './Settings.tsx';
import {
  budgetPoints,
  budgetRows,
  budgetState,
  currentPlan,
  goalEvolutions,
  goalTriggers,
  guideTargets,
} from './state.ts';
import { Basis, Summary } from './Summary.tsx';
import { useTrainingSync } from './sync.ts';
import { SyncStatus } from './SyncStatus.tsx';
import { headline, needsCheck, pickRows } from './view.ts';
import './skill-budget.css';

/**
 * 스킬 데이터와 저장된 계획을 읽는다. 지난번 공략이나 계획 읽기가 실패했으면 화면을 열 때와 [다시 시도]에서 다시 읽는다.
 * 계획을 읽기 전에는 어느 육성의 것인지 몰라 본문을 보이지 않는다
 */
const loadPage = async () => {
  requestGuides();
  const data = await loadData();
  // 그사이 더 나중에 시작한 읽기가 있으면 reload는 값을 넣지 않고 끝난다
  while (!budgetState.loaded.value) await budgetState.reload();
  return data;
};

function AddSkill({
  run,
  data,
  options,
}: {
  run: string | null;
  data: BudgetData;
  options: readonly PickerOption[];
}) {
  const add = async (skill: SkillInfo) => {
    const key = newRowKey();
    // 저장된 최신 값에 더한다. 다른 탭이 같은 스킬을 먼저 넣었으면 그대로 둔다
    let added = false;
    const saved = await savePlan(run, (s) => {
      const next = addSkill(s, skill, key);
      added = !!next;
      return next ?? s;
    });
    if (!saved) return;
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
  run,
  onReset,
}: {
  open: boolean;
  onClose: () => void;
  run: string | null;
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
          <Button onClick={onClose}>{m.close}</Button>
          <Button
            variant="danger"
            onClick={() => {
              onClose();
              onReset();
              void savePlan(run, resetState).then((ok) => ok && toast.success(m.resetDone));
            }}
          >
            {m.reset}
          </Button>
        </>
      }
    >
      <p>{m.resetConfirm}</p>
      {budgetState.value.value.link && <p class="uma-muted">{m.resetLinked}</p>}
    </Dialog>
  );
}

export default function SkillBudgetPage(_: FeaturePageProps) {
  const { data, error, retry } = useLoad(loadPage);
  useTrainingSync();
  if (error)
    return (
      <div class="spb-page">
        <PageHeader title={m.title} />
        <EmptyState
          icon="warning"
          title={budgetData.value ? m.stateFailed : m.loadFailed}
          action={<Button onClick={retry}>{m.retry}</Button>}
        />
      </div>
    );
  if (!data)
    return (
      <div class="spb-page">
        <PageHeader title={m.title} />
        <Skeleton height="12rem" />
      </div>
    );
  const run = budgetState.value.value.link?.activeId ?? null;
  return <Plan key={run ?? ''} run={run} data={data} />;
}

/**
 * 육성 하나의 계획. 육성이 바뀌면(key) 새로 그려 열린 창과 적던 글자를 모두 버린다. 앞 육성을 보며 적던 것이 새 육성에 들어가지
 * 않게 한다(B19). 그리기 전에 누른 것도 run으로 앞 육성에 저장된다
 */
function Plan({ run, data }: { run: string | null; data: BudgetData }) {
  const importOpen = useSignal(false);
  const resetOpen = useSignal(false);
  const selected = useSignal<string | null>(null);
  const select = (key: string) => (selected.value = key);
  const close = () => (selected.value = null);
  const rows = budgetRows.value;
  const plan = currentPlan.value;

  const skillOptions = useMemo<PickerOption[]>(
    () =>
      data.index.all
        .filter(isPurchasable)
        .map((x) => ({ value: x.id, label: x.name, keywords: [x.id] })),
    [data],
  );

  const picks = pickRows(
    plan,
    guideTargets.value?.prioritizedSkillIds,
    goalTriggers.value,
    goalEvolutions.value,
  );
  const selRow = rows.find((r) => r.key === selected.value) ?? null;
  const selCandidate = plan?.candidates.find((c) => c.key === selected.value) ?? null;

  const toCheck = plan?.candidates.filter(needsCheck) ?? [];
  const head = headline(plan, budgetPoints.value, {
    rows: rows.length,
    working: goalProfileStatus.value === 'loading',
  });
  const openImport = () => (importOpen.value = true);
  // 큰 버튼은 지금 할 일 하나: 후보가 없으면 가져오기, 확인할 것이 있으면 확인. 둘 다 아니면 가져오기는 보통 크기다
  const main = rows.length === 0 ? 'import' : toCheck.length ? 'check' : null;

  return (
    <div class="spb-page">
      <PageHeader
        kind="sentence"
        title={head.title}
        note={head.note?.replaceAll(' Pt', '\u00a0Pt')}
      />
      <div class="spb-bar">
        <PointsField run={run} />
        <div class="spb-actions">
          {main !== 'import' && (
            <Button variant={main ? 'secondary' : 'primary'} icon="import" onClick={openImport}>
              {m.import.open}
            </Button>
          )}
          <MoreMenu data={data} onReset={() => (resetOpen.value = true)} />
        </div>
      </div>
      <SyncStatus run={run} />
      {main && (
        <div class="spb-main">
          <Button
            variant="primary"
            size="lg"
            block
            icon={main === 'import' ? 'import' : undefined}
            onClick={main === 'import' ? openImport : () => select(toCheck[0]!.key)}
          >
            {main === 'import' ? m.import.title : m.check(toCheck.length)}
          </Button>
        </div>
      )}
      <GoalLine />
      {rows.length > 0 && (
        <>
          <Summary />
          {picks.length > 0 && <PickTable rows={picks} onSelect={select} />}
        </>
      )}
      <div class="spb-more">
        <AddSkill run={run} data={data} options={skillOptions} />
        <div>
          {rows.length > 0 && (
            <AllCandidates
              data={data}
              rows={rows}
              plan={plan}
              selected={selected.value}
              onSelect={select}
            />
          )}
          <Conditions />
          {rows.length > 0 && <Basis />}
        </div>
      </div>
      <ImportDrawer
        open={importOpen.value}
        onClose={() => (importOpen.value = false)}
        run={run}
        data={data}
      />
      <RowDrawer
        row={selRow}
        run={run}
        candidate={selCandidate}
        skip={(selected.value && plan?.skips[selected.value]) || null}
        data={data}
        skillOptions={skillOptions}
        onClose={close}
      />
      <ResetDialog
        open={resetOpen.value}
        onClose={() => (resetOpen.value = false)}
        run={run}
        onReset={close}
      />
    </div>
  );
}
