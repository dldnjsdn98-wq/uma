/**
 * 스킬 구입(SPB): 보유 Pt·할인·균형 → 추천 구입 목록(왜 골랐는지)·남는 Pt·균형 경고.
 * 전체 후보 표와 계산 근거는 접어 둔다(docs/05 8장).
 */
import { useSignal } from '@preact/signals';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { goalProfileStatus, activeGoalProfile } from '@uma/feature-goal/selectors';
import type { FeaturePageProps } from '@uma/schema';
import { navigate, usePlatform } from '@uma/runtime';
import {
  Badge,
  Button,
  Collapsible,
  Dialog,
  EmptyState,
  Field,
  HelpIcon,
  Icon,
  IconButton,
  Input,
  Picker,
  PageHeader,
  Popover,
  Segmented,
  Skeleton,
  Stat,
  StatRow,
  Switch,
  Table,
  ThemeProvider,
  toast,
  type Column,
  type PickerOption,
} from '@uma/ui';
import { updateState } from './actions.ts';
import { loadData, requestGuides, type BudgetData } from './data.ts';
import { ImportDrawer } from './ImportDrawer.tsx';
import { m } from './messages.ts';
import { addSkill, backupFileName, parseBackup, resetState, toBackupJson } from './model.ts';
import { RowDrawer } from './RowDrawer.tsx';
import { budgetState, currentPlan, guideTargets } from './state.ts';
import { fmtInt, parsePoints } from './view.ts';
import {
  candidateRows,
  CLASS_ICON,
  excludedGroups,
  skillClass,
  fmtValue,
  GRADE_TONE,
  pickRows,
  WHY_TONE,
  type CandidateRow,
  type PickRow,
} from './view.ts';
import './skill-budget.css';

/** 저장. 실패하면 알리고 false(그때는 성공 알림을 띄우지 않는다) */
const save = (fn: Parameters<typeof updateState>[0]): Promise<boolean> =>
  updateState(fn).then(
    () => true,
    () => (toast.error(m.saveFailed), false),
  );

function useData() {
  const [state, setState] = useState<{ data?: BudgetData; error?: unknown }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    // 지난번 공략 읽기가 실패했으면 화면을 열 때 다시 읽는다
    requestGuides();
    loadData().then(
      (data) => alive && setState({ data }),
      (error: unknown) => alive && setState({ error }),
    );
    return () => {
      alive = false;
    };
  }, [attempt]);
  return { ...state, retry: () => (setState({}), setAttempt((n) => n + 1)) };
}

const DISCOUNTS = [0, 4, 10] as const;

function Settings() {
  const s = budgetState.value.value;
  const [points, setPoints] = useState(fmtInt(s.points));
  useEffect(() => setPoints(fmtInt(s.points)), [s.points]);
  return (
    <div class="spb-settings">
      <Field label={m.settings.points} help={m.settings.pointsHelp}>
        {(id) => (
          <Input
            id={id}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={points}
            onChange={(v) => {
              setPoints(v);
              const n = parsePoints(v);
              if (n != null) void save((st) => ({ ...st, points: n }));
            }}
            onBlur={() => setPoints(fmtInt(budgetState.value.value.points))}
          />
        )}
      </Field>
      <div class="spb-field">
        <span class="spb-label">
          {m.settings.discount} <HelpIcon>{m.settings.discountHelp}</HelpIcon>
        </span>
        <Segmented
          label={m.settings.discount}
          value={String(s.discount)}
          items={DISCOUNTS.map((d) => ({ value: String(d), label: m.settings.discounts[d] }))}
          onChange={(v) => void save((st) => ({ ...st, discount: Number(v) as 0 | 4 | 10 }))}
        />
      </div>
      <div class="spb-field">
        <span class="spb-label">
          {m.settings.balance} <HelpIcon>{m.settings.balanceHelp}</HelpIcon>
        </span>
        <Switch
          checked={s.balance}
          onChange={(balance) => void save((st) => ({ ...st, balance }))}
          label={s.balance ? '켬' : '끔'}
        />
      </div>
    </div>
  );
}

function GoalLine() {
  const profile = activeGoalProfile.value;
  const status = goalProfileStatus.value;
  if (status === 'loading') return <Skeleton width="12rem" />;
  if (!profile)
    return (
      <div class="spb-row">
        <Badge tone="warn" icon="warning">
          {m.goal.none}
        </Badge>
        <span class="uma-muted">{m.goal.noneHint}</span>
        <Button size="sm" icon="target" onClick={() => navigate('/goal')}>
          {m.goal.set}
        </Button>
      </div>
    );
  return (
    <div class="spb-row">
      <Icon name="target" />
      <span class="uma-strong">{profile.goal.name}</span>
      {!profile.goal.name.includes(m.paces[profile.goal.pace] ?? '') && (
        <Badge>{m.paces[profile.goal.pace]}</Badge>
      )}
      <Badge tone={profile.valuator.measured ? 'ok' : 'neutral'}>
        {profile.valuator.measured ? m.goal.measured : m.goal.estimated}
      </Badge>
      <HelpIcon>{m.goal.valueHelp}</HelpIcon>
      {(guideTargets.value?.prioritizedSkillIds.length ?? 0) > 0 && (
        <Badge tone="accent">{m.goal.guide}</Badge>
      )}
    </div>
  );
}

/** 추천에 든 그 분야 스킬 수(회복량이 있는 스킬 / 종반 가속 스킬) */
const pickedIn = (
  items: readonly { recoveryPct: number; lateAccel: boolean }[],
  kind: 'recovery' | 'acceleration',
) => items.filter((c) => (kind === 'recovery' ? c.recoveryPct > 0 : c.lateAccel)).length;

function Summary() {
  const plan = currentPlan.value;
  const s = budgetState.value.value;
  const r = plan?.result;
  if (!r) return null;
  if (!r.ok)
    return (
      <p class="uma-field__error" role="alert">
        {m.error(r.error)}
      </p>
    );
  return (
    <div class="spb-stack">
      <StatRow>
        <Stat
          label={m.stats.used}
          value={r.cost.toLocaleString('ko-KR')}
          unit={`/ ${s.points.toLocaleString('ko-KR')} Pt`}
        />
        <Stat label={m.stats.left} value={r.remaining.toLocaleString('ko-KR')} unit="Pt" accent />
        <Stat label={m.stats.picks} value={r.items.length} unit={m.stats.picksUnit} />
      </StatRow>
      {r.balance.length > 0 && (
        <div class="spb-stack spb-stack--tight" role="status" data-testid="spb-balance">
          {r.balance.some((b) => b.met) && (
            <div class="spb-row">
              {r.balance
                .filter((b) => b.met)
                .map((b) => (
                  <Badge key={b.kind} tone="ok" icon="check" title={m.balance.detail(b)}>
                    {m.balance.met[b.kind]}
                  </Badge>
                ))}
            </div>
          )}
          {r.balance
            .filter((b) => !b.met)
            .map((b) => (
              <p key={b.kind} class="spb-alert">
                <Icon name="warning" label={m.balance.detail(b)} />
                <span>{m.balance.short(b.kind, pickedIn(r.items, b.kind))}</span>
              </p>
            ))}
        </div>
      )}
    </div>
  );
}

/** 계산 근거(SPB-01·05): 평가기, 효율 공식, 고르는 순서. 접어 둔다 */
function Basis() {
  const profile = activeGoalProfile.value;
  const s = budgetState.value.value;
  const guide = (guideTargets.value?.prioritizedSkillIds.length ?? 0) > 0;
  return (
    <Collapsible title={m.basis.title}>
      <ul class="spb-list uma-muted">
        <li>{profile ? m.basis.valuator(profile.valuator.measured) : m.basis.noGoal}</li>
        <li>{m.basis.formula}</li>
        <li>{m.basis.order(s.balance && !!profile, guide)}</li>
        <li>{m.basis.reference}</li>
      </ul>
    </Collapsible>
  );
}

function PickTable({
  rows,
  onSelect,
}: {
  rows: readonly PickRow[];
  onSelect: (key: string) => void;
}) {
  const columns: Column<PickRow>[] = [
    { key: 'name', header: m.result.skill, cell: (r) => r.candidate.name },
    {
      key: 'why',
      header: m.result.why,
      phone: { under: 'name' },
      cell: (r) => <Badge tone={WHY_TONE[r.why]}>{m.why[r.why]}</Badge>,
    },
    {
      key: 'grade',
      header: m.result.grade,
      phone: 'hide',
      cell: (r) =>
        r.candidate.grade ? (
          <Badge tone={GRADE_TONE[r.candidate.grade]}>{m.grades[r.candidate.grade]}</Badge>
        ) : null,
    },
    {
      key: 'cost',
      header: m.result.cost,
      numeric: true,
      cell: (r) => (r.candidate.cost == null ? '—' : fmtInt(r.candidate.cost)),
    },
    {
      key: 'value',
      header: (
        <span>
          {m.result.value} <HelpIcon>{m.result.valueHelp}</HelpIcon>
        </span>
      ),
      numeric: true,
      cell: (r) => fmtValue(r.candidate.value),
    },
  ];
  return (
    <Table
      caption={m.result.caption}
      columns={columns}
      rows={rows}
      rowKey={(r) => r.key}
      onRowClick={(r) => onSelect(r.key)}
      empty={<EmptyState icon="coins" title={m.result.empty} />}
    />
  );
}

function CandidateTable({
  rows,
  selected,
  onSelect,
  data,
}: {
  rows: readonly CandidateRow[];
  selected: string | null;
  onSelect: (key: string) => void;
  data: BudgetData;
}) {
  const classOf = (r: CandidateRow) =>
    skillClass(r.row.skillId ? data.index.byId(r.row.skillId) : undefined, r.candidate);
  const columns: Column<CandidateRow>[] = [
    {
      key: 'name',
      header: m.result.skill,
      sortValue: (r) => r.row.name,
      cell: (r) => (
        <span class="spb-name">
          {r.picked && <Icon name="check" label={m.candidates.picked} />}
          <Icon name={CLASS_ICON[classOf(r)]} label={m.classes[classOf(r)]} />
          {r.row.name}
        </span>
      ),
    },
    {
      key: 'state',
      header: '',
      phone: { under: 'name' },
      cell: (r) =>
        r.row.owned ? (
          <Badge>{m.candidates.owned}</Badge>
        ) : r.candidate?.reason ? (
          <Badge tone={r.candidate.reason === 'unreviewed' ? 'warn' : 'neutral'}>
            {m.reasonText(r.candidate.reason)}
          </Badge>
        ) : r.row.required ? (
          <Badge tone="accent">{m.why.required}</Badge>
        ) : null,
    },
    {
      key: 'hint',
      header: m.candidates.hint,
      phone: { under: 'name', label: true },
      numeric: true,
      sortValue: (r) => r.row.hintLv ?? -1,
      cell: (r) => (r.row.hintLv == null ? '—' : `Lv${r.row.hintLv}`),
    },
    {
      key: 'cost',
      header: m.result.cost,
      numeric: true,
      sortValue: (r) => r.candidate?.cost ?? Infinity,
      cell: (r) => (r.candidate?.cost == null ? '—' : fmtInt(r.candidate.cost)),
    },
    {
      key: 'value',
      header: m.result.value,
      numeric: true,
      sortValue: (r) => r.candidate?.value ?? -1,
      cell: (r) => fmtValue(r.candidate?.value),
    },
    {
      key: 'ratio',
      header: '/100Pt',
      phone: 'hide',
      numeric: true,
      sortValue: (r) => r.candidate?.referenceRatio ?? -1,
      cell: (r) =>
        r.candidate?.referenceRatio == null ? '—' : (r.candidate.referenceRatio * 100).toFixed(2),
    },
  ];
  return (
    <ThemeProvider density="compact">
      <Table
        caption={m.candidates.caption}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.row.key}
        selectedKey={selected}
        onRowClick={(r) => onSelect(r.row.key)}
        initialSort={{ key: 'ratio', dir: 'desc' }}
        maxHeight="28rem"
        virtual
        empty={<EmptyState icon="coins" title={m.result.emptyNoRows} />}
      />
    </ThemeProvider>
  );
}

function MoreMenu({ data, onReset }: { data: BudgetData; onReset: () => void }) {
  const platform = usePlatform();
  const exportJson = async () => {
    const r = await platform.files.save({
      suggestedName: backupFileName(),
      data: new Blob([toBackupJson(budgetState.value.value)], { type: 'application/json' }),
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (r.saved) toast.success(m.backup.exported);
  };
  const importJson = async () => {
    const [file] = await platform.files.open({ filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (!file) return;
    const r = parseBackup(await file.text(), data.index.byId);
    if (!r.ok) {
      toast.error(m.backup.errors[r.error]);
      return;
    }
    if (await save(() => r.state)) toast.success(m.backup.restored);
  };
  return (
    <Popover
      align="end"
      label={m.more}
      trigger={<IconButton variant="ghost" icon="more" label={m.more} />}
    >
      {(close) => (
        <div role="menu" aria-label={m.more}>
          {(
            [
              ['download', m.backup.export, exportJson],
              ['upload', m.backup.import, importJson],
              ['trash', m.reset, onReset],
            ] as const
          ).map(([icon, label, run]) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              class="uma-menu-item"
              onClick={() => {
                close();
                void run();
              }}
            >
              <Icon name={icon} />
              {label}
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
}

export default function SkillBudgetPage(_: FeaturePageProps) {
  const { data, error, retry } = useData();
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
  const all = candidateRows(s.rows, plan);
  const excluded = plan?.candidates.filter((c) => c.reason != null).length ?? 0;
  const excludedList = excludedGroups(plan);
  const selRow = s.rows.find((r) => r.key === selected.value) ?? null;
  const selCandidate = plan?.candidates.find((c) => c.key === selected.value) ?? null;

  return (
    <div class="spb-page">
      {header}
      <GoalLine />
      <Settings />
      <Field label={m.candidates.add}>
        {() => (
          <Picker
            label={m.candidates.addLabel}
            placeholder={m.candidates.addPlaceholder}
            mode="popover"
            limit={50}
            value={null}
            options={skillOptions}
            onChange={(id) => {
              const skill = data.index.byId(id);
              if (!skill) return;
              const next = addSkill(budgetState.value.value, skill);
              if (!next) {
                toast.error(m.candidates.duplicate);
                return;
              }
              void save(() => next).then(
                (ok) => ok && toast.success(m.candidates.added(skill.name)),
              );
            }}
          />
        )}
      </Field>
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
          <Collapsible title={m.candidates.title(s.rows.length)}>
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
                rows={all}
                selected={selected.value}
                onSelect={(k) => (selected.value = k)}
              />
            </div>
          </Collapsible>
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
      <Dialog
        open={resetOpen.value}
        onClose={() => (resetOpen.value = false)}
        title={m.reset}
        footer={
          <>
            <Button onClick={() => (resetOpen.value = false)}>{m.cancel}</Button>
            <Button
              variant="danger"
              onClick={() => {
                resetOpen.value = false;
                selected.value = null;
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
    </div>
  );
}
