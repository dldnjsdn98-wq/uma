import { useSignal } from '@preact/signals';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { FeaturePageProps } from '@uma/schema';
import type { Goal, GoalProfile, SkillGrade, SkillValuation } from '@uma/schema/goal';
import { raceContext } from '@uma/domain/race';
import { intents, navigate, todayKst } from '@uma/runtime';
import {
  Badge,
  Button,
  Chip,
  ChipGroup,
  Collapsible,
  CourseRail,
  Dialog,
  EmptyState,
  HelpIcon,
  Icon,
  IconButton,
  PageHeader,
  SearchInput,
  Skeleton,
  Stat,
  Switch,
  StatRow,
  Table,
  ThemeProvider,
  toast,
  Tooltip,
  type Column,
} from '@uma/ui';
import { activeGoal, deleteGoal, editGoal, goalState, setActive } from './actions.ts';
import { retryProfile } from './engine.ts';
import { BalanceEditor } from './BalanceEditor.tsx';
import { loadBase, type BaseData } from './data.ts';
import { GoalEditor } from './GoalEditor.tsx';
import { m } from './messages.ts';
import { setBalanceRule, setSkillMark, setSkillWeight } from './model.ts';
import { activeGoalProfile, goalProfileStatus } from './selectors.ts';
import { WhyDrawer } from './WhyDrawer.tsx';
import {
  courseRail,
  filterSkillRows,
  GRADE_TONE,
  raceSummary,
  skillRows,
  topSkills,
  shownRanks,
  zoneText,
  type SkillRow,
} from './view.ts';
import './goal.css';

function useBase() {
  const [state, setState] = useState<{ base?: BaseData; error?: unknown }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    loadBase().then(
      (base) => alive && setState({ base }),
      (error: unknown) => alive && setState({ error }),
    );
    return () => {
      alive = false;
    };
  }, [attempt]);
  return { ...state, retry: () => (setState({}), setAttempt((n) => n + 1)) };
}

const fail = () => toast.error(m.saveFailed);

function GoalList({ goals, activeId }: { goals: readonly Goal[]; activeId: string | null }) {
  return (
    <ChipGroup label={m.list}>
      {goals.map((g) => (
        <Chip
          key={g.id}
          selected={g.id === activeId}
          onClick={() => g.id !== activeId && void setActive(g.id).catch(fail)}
        >
          {g.name}
        </Chip>
      ))}
    </ChipGroup>
  );
}

function Summary({ profile, today }: { profile: GoalProfile; today: string }) {
  const r = profile.race;
  return (
    <div class="goal-row" data-testid="goal-summary">
      <span class="uma-strong">{r.name}</span>
      <Badge>{m.paces[profile.goal.pace]}</Badge>
      <span class="uma-muted">{raceSummary(profile)}</span>
      {r.status === 'estimated' && (
        <Badge tone="warn" icon="warning">
          {m.summary.estimated}
        </Badge>
      )}
      {r.endKr && r.endKr < today && <Badge>{m.summary.ended}</Badge>}
      {raceContext(r).rules.banDebuffs && (
        <Badge tone="danger" icon="error">
          {m.summary.debuffBan}
        </Badge>
      )}
      {r.banned.length > 0 && (
        <Badge title={r.banned.join(', ')}>{m.summary.banned(r.banned.length)}</Badge>
      )}
      {profile.guide && profile.guide.skillCount > 0 && (
        <Tooltip
          content={m.summary.guideHelp(
            profile.guide.guideKey,
            profile.guide.skillCount,
            profile.guide.accelMin,
            profile.guide.referenceStamina,
          )}
        >
          <span tabIndex={0} data-testid="goal-guide-badge">
            <Badge tone="accent" icon="map">
              {m.summary.guide}
            </Badge>
          </span>
        </Tooltip>
      )}
      {profile.course.estimated && <Badge>{m.summary.courseEstimated}</Badge>}
    </div>
  );
}

/** 균형 규칙의 최소 회복은 0.5% 단위로 올린 값이라(5.9% → 6%) 다르면 함께 보인다 */
function ruleHint(profile: GoalProfile): string | undefined {
  const rule = profile.balance.find((b) => b.kind === 'recovery');
  if (!rule || rule.kind !== 'recovery' || !rule.enabled) return undefined;
  return rule.minPct !== profile.recovery.requiredPct ? m.stats.ruleMin(rule.minPct) : undefined;
}

function StatsPanel({ profile }: { profile: GoalProfile }) {
  const w = profile.statProfile.weights;
  const rec = profile.recovery;
  return (
    <StatRow>
      {profile.statProfile.order.map((k) => (
        <Stat key={k} label={m.stats.names[k]} value={Math.round(w[k] * 100)} unit="%" />
      ))}
      <Stat
        label={m.stats.recovery}
        value={rec.requiredPct}
        unit={m.stats.recoveryUnit}
        hint={ruleHint(profile)}
        help={m.stats.recoveryHelp({
          start: rec.conserveWindow.start,
          end: rec.conserveWindow.end,
          spurt: rec.spurtPct,
          stamina: rec.referenceStamina,
          free: rec.staminaWithoutRecovery,
          duel: rec.staminaDuel.eligible ? rec.staminaDuel.threshold : null,
          duelCoef: rec.staminaDuel.coefficient,
          extreme: rec.conserveMode === 'extreme',
        })}
        accent
      />
    </StatRow>
  );
}

/** 등급 근거 출처: 공략 우선순위 / 수집 마신차 / 추정(아이콘 + 툴팁) */
function BasisIcon({ v }: { v: SkillValuation }) {
  const kind =
    v.guideRank != null
      ? 'guide'
      : v.confidence === 'measured'
        ? 'measured'
        : v.confidence === 'estimated'
          ? 'estimated'
          : null;
  if (!kind) return null;
  const icon = kind === 'guide' ? 'map' : kind === 'measured' ? 'check' : 'flask';
  return (
    <Tooltip content={m.basis[kind]}>
      <span tabIndex={0} aria-label={m.basis[kind]} data-basis={kind}>
        <Icon name={icon} />
      </span>
    </Tooltip>
  );
}

const GRADES: readonly SkillGrade[] = ['required', 'core', 'nice', 'none'];

function SkillTable({
  rows,
  profile,
  selected,
  onSelect,
  caption,
  virtual,
  displayRank,
}: {
  rows: readonly SkillRow[];
  profile: GoalProfile;
  selected: string | null;
  onSelect: (id: string) => void;
  caption: string;
  virtual?: boolean;
  /** 화면에 보이는 순위(한국 미출시를 뺀 순서). 없으면 빈칸 */
  displayRank: ReadonlyMap<string, number>;
}) {
  const columns: Column<SkillRow>[] = [
    {
      key: 'rank',
      header: m.skills.col.rank,
      numeric: true,
      width: '3.5rem',
      cell: (r) => displayRank.get(r.v.skillId) ?? '',
    },
    {
      key: 'name',
      header: m.skills.col.name,
      cell: (r) => (
        <span class="goal-name">
          {r.name}
          <span class="uma-muted">{m.categories[r.v.category]}</span>
        </span>
      ),
    },
    {
      key: 'grade',
      header: m.skills.col.grade,
      width: '7rem',
      // 폰: 이름 아래 둘째 줄로 접는다(핵심 표에서는 모두 '핵심'이라 열을 따로 둘 필요가 없다)
      phone: { under: 'name' },
      cell: (r) => <Badge tone={GRADE_TONE[r.v.grade]}>{m.grades[r.v.grade]}</Badge>,
    },
    {
      key: 'value',
      header: m.skills.col.value,
      numeric: true,
      width: '5rem',
      cell: (r) => (r.v.suitable ? r.v.score.toFixed(2) : ''),
    },
    {
      key: 'basis',
      header: <span class="uma-visually-hidden">{m.basis.label}</span>,
      width: '2.5rem',
      // 근거 아이콘은 행을 누르면 여는 '왜 이 등급인가'에도 나온다
      phone: 'hide',
      cell: (r) => <BasisIcon v={r.v} />,
    },
    {
      key: 'zone',
      header: m.skills.col.zone,
      width: '9rem',
      phone: { under: 'name', label: true },
      cell: (r) => <span class="uma-muted">{zoneText(r.v.zones, profile.course.distance)}</span>,
    },
  ];
  return (
    <ThemeProvider density="compact">
      <Table
        caption={caption}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.v.skillId}
        selectedKey={selected}
        onRowClick={(r) => onSelect(r.v.skillId)}
        maxHeight={virtual ? '60vh' : undefined}
        virtual={virtual}
        empty={<EmptyState icon="search" title={m.skills.empty} />}
      />
    </ThemeProvider>
  );
}

function ProfileView({
  goal,
  profile,
  base,
}: {
  goal: Goal;
  profile: GoalProfile;
  base: BaseData;
}) {
  const today = todayKst.value;
  const selected = useSignal<string | null>(null);
  const query = useSignal('');
  const grades = useSignal<ReadonlySet<SkillGrade>>(new Set());
  const unlocalized = useSignal(false);
  const rows = useMemo(() => skillRows(profile, base.index), [profile, base]);
  const ranks = useMemo(() => shownRanks(rows), [rows]);
  const top = useMemo(
    () => topSkills(rows.filter((r) => r.entry.localized || r.v.grade === 'required')),
    [rows],
  );
  const visible = useMemo(
    () =>
      filterSkillRows(rows, {
        query: query.value,
        grades: grades.value,
        includeUnlocalized: unlocalized.value,
      }),
    [rows, query.value, grades.value, unlocalized.value],
  );
  const rail = courseRail(profile);
  const selRow = selected.value ? (rows.find((r) => r.v.skillId === selected.value) ?? null) : null;
  const toggleGrade = (g: SkillGrade) => {
    const next = new Set(grades.value);
    if (next.has(g)) next.delete(g);
    else next.add(g);
    grades.value = next;
  };

  return (
    <div class="goal-stack">
      <Summary profile={profile} today={today} />
      <CourseRail
        label={m.summary.rail(profile.race.name)}
        length={profile.course.distance}
        format={(x) => `${x}m`}
        segments={rail.segments}
        slopes={rail.slopes}
        markers={rail.markers}
        ranges={
          selRow
            ? selRow.v.zones.map((z) => ({ from: z.start, to: z.end, tone: 'accent' as const }))
            : []
        }
      />
      <div class="goal-row goal-row--spread">
        <StatsPanel profile={profile} />
        <Button
          variant="ghost"
          size="sm"
          icon="flask"
          onClick={() => void intents.send('stamina.open', { fromGoal: true }).catch(fail)}
        >
          {m.stats.openStamina}
        </Button>
      </div>
      <section class="goal-section" aria-labelledby="goal-top">
        <div class="goal-row goal-row--spread">
          <h2 id="goal-top" class="uma-section-title">
            {m.skills.top}
          </h2>
          <span class="uma-muted">
            {m.stats.valuator}: {profile.valuator.label}
          </span>
        </div>
        {top.length === 0 ? (
          <EmptyState icon="book" title={m.skills.noCore} />
        ) : (
          <SkillTable
            rows={top}
            displayRank={ranks}
            profile={profile}
            selected={selected.value}
            onSelect={(id) => (selected.value = id)}
            caption={m.skills.top}
          />
        )}
      </section>
      <Collapsible title={m.skills.all}>
        <div class="goal-stack">
          <div class="goal-row">
            <div class="goal-grow">
              <SearchInput
                label={m.skills.search}
                value={query.value}
                onChange={(q) => (query.value = q)}
              />
            </div>
          </div>
          <div class="goal-row goal-row--spread">
            <ChipGroup label={m.skills.gradeFilter}>
              {GRADES.map((g) => (
                <Chip key={g} selected={grades.value.has(g)} onClick={() => toggleGrade(g)}>
                  {m.grades[g]}
                </Chip>
              ))}
              <Chip
                selected={unlocalized.value}
                onClick={() => (unlocalized.value = !unlocalized.value)}
              >
                {m.skills.unlocalized}
              </Chip>
            </ChipGroup>
            <span data-testid="goal-skill-count" aria-live="polite">
              {m.skills.count(visible.length)}
            </span>
          </div>
          <SkillTable
            rows={visible}
            displayRank={ranks}
            profile={profile}
            selected={selected.value}
            onSelect={(id) => (selected.value = id)}
            caption={m.skills.all}
            virtual
          />
        </div>
      </Collapsible>
      <Collapsible title={m.balance.title}>
        <div class="goal-stack">
          <div class="goal-row goal-row--spread">
            <HelpIcon label={m.balance.title}>{m.balance.help}</HelpIcon>
            <div class="goal-row">
              <Switch
                checked={goal.conserveMode === 'extreme'}
                onChange={(on) =>
                  void editGoal(goal.id, (g) => ({
                    ...g,
                    conserveMode: on ? 'extreme' : 'normal',
                  })).catch(fail)
                }
                label={m.balance.extreme}
              />
              <HelpIcon label={m.balance.extreme}>{m.balance.extremeHelp}</HelpIcon>
            </div>
          </div>
          <BalanceEditor
            rules={profile.balance}
            custom={goal.balance != null}
            onChange={(rule) =>
              void editGoal(goal.id, (g) => setBalanceRule(g, profile.balance, rule)).catch(fail)
            }
            onReset={() =>
              void editGoal(goal.id, (g) => ({ ...g, balance: null }))
                .then(() => toast.success(m.balance.resetDone))
                .catch(fail)
            }
          />
        </div>
      </Collapsible>
      <WhyDrawer
        row={selRow}
        profile={profile}
        onClose={() => (selected.value = null)}
        onMark={(id, mark) =>
          void editGoal(goal.id, (g) => setSkillMark(g, id, mark === 'none' ? null : mark)).catch(
            fail,
          )
        }
        onWeight={(id, w) => void editGoal(goal.id, (g) => setSkillWeight(g, id, w)).catch(fail)}
      />
    </div>
  );
}

export default function GoalPage({ query }: FeaturePageProps) {
  const { base, error, retry } = useBase();
  const s = goalState.value.value;
  const goal = activeGoal(s);
  const profile = activeGoalProfile.value;
  const status = goalProfileStatus.value;
  const [editor, setEditor] = useState<{ open: boolean; goal: Goal | null }>({
    open: false,
    goal: null,
  });
  const [confirm, setConfirm] = useState(false);
  const wantsNew = query.get('new') === '1';

  useEffect(() => {
    if (wantsNew && base) {
      setEditor({ open: true, goal: null });
      navigate('/goal', { replace: true });
    }
  }, [wantsNew, base]);

  const actions = (
    <>
      {/* 공략 모음(T08)은 메뉴 대신 여기서 연다(docs/05 3장). 기능끼리는 경로로만 잇는다 */}
      <Button icon="map" onClick={() => navigate('/guides')}>
        {m.fromGuide}
      </Button>
      {/* 목표가 없으면 본문 빈 상태가 같은 주요 버튼을 가진다(주요 버튼은 한 화면에 하나) */}
      {(goal || !base || !goalState.loaded.value) && (
        <Button
          variant="primary"
          icon="plus"
          disabled={!base}
          onClick={() => setEditor({ open: true, goal: null })}
        >
          {m.create}
        </Button>
      )}
    </>
  );

  let body;
  if (error) {
    body = (
      <EmptyState
        icon="error"
        title={m.loadFailed}
        action={<Button onClick={retry}>{m.retry}</Button>}
      />
    );
  } else if (!base || !goalState.loaded.value) {
    body = (
      <div aria-busy="true">
        <Skeleton lines={8} />
      </div>
    );
  } else if (!goal) {
    body = (
      <EmptyState
        icon="target"
        title={m.none}
        action={
          <Button
            variant="primary"
            icon="plus"
            onClick={() => setEditor({ open: true, goal: null })}
          >
            {m.create}
          </Button>
        }
      />
    );
  } else {
    body = (
      <div class="goal-stack">
        <div class="goal-row goal-row--spread">
          <GoalList goals={s.goals} activeId={s.activeId} />
          <div class="goal-row goal-row--loose">
            <IconButton
              icon="sliders"
              label={m.edit}
              onClick={() => setEditor({ open: true, goal })}
            />
            <IconButton icon="trash" label={m.remove} onClick={() => setConfirm(true)} />
          </div>
        </div>
        {status === 'error' ? (
          <EmptyState
            icon="warning"
            title={m.computeFailed}
            action={
              <div class="goal-row">
                <Button onClick={retryProfile}>{m.retry}</Button>
                <Button variant="ghost" onClick={() => setEditor({ open: true, goal })}>
                  {m.edit}
                </Button>
              </div>
            }
          />
        ) : !profile ? (
          <div aria-busy="true">
            <Skeleton lines={8} />
          </div>
        ) : (
          <ProfileView goal={goal} profile={profile} base={base} />
        )}
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title={m.title}
        actions={
          <>
            {goal && profile && <HelpIcon label={m.title}>{m.noneHint}</HelpIcon>}
            {actions}
          </>
        }
      />
      {body}
      {base && (
        <GoalEditor
          open={editor.open}
          goal={editor.goal}
          base={base}
          today={todayKst.value}
          onClose={() => setEditor({ open: false, goal: null })}
        />
      )}
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={goal ? m.removeConfirm(goal.name) : ''}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              {m.editor.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirm(false);
                if (goal)
                  void deleteGoal(goal.id)
                    .then(() => toast.success(m.removed))
                    .catch(fail);
              }}
            >
              {m.remove}
            </Button>
          </>
        }
      />
    </>
  );
}
