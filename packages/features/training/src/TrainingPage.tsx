import { useEffect, useMemo, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { videoFileSource, type CaptureSourceInfo, type FrameSource } from '@uma/capture';
import {
  matchEventTitle,
  remainingEvents,
  statProgress,
  summarizeChoice,
  timeline,
  hintRows,
  latestTurn,
  STAT_KEYS,
  type HintRow,
  type OwnerEvents,
  type TimelineRow,
} from '@uma/domain/training';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { budgetPlan } from '@uma/feature-skill-budget/selectors';
import { ASSET_BASE, usePlatform } from '@uma/runtime';
import type { FeaturePageProps } from '@uma/schema';
import {
  Badge,
  Button,
  Chart,
  Checkbox,
  Chip,
  ChipGroup,
  CourseRail,
  Dialog,
  EmptyState,
  HelpIcon,
  IconButton,
  ImageCard,
  Input,
  PageHeader,
  Panel,
  Picker,
  ProgressBar,
  Segmented,
  Stat,
  StatRow,
  Switch,
  Table,
  Tabs,
  toast,
  type Column,
} from '@uma/ui';
import { deckEvents, loadBase, names, skills, tiers } from './data.ts';
import { m } from './messages.ts';
import {
  describeChoice,
  gradeOf,
  isImportant,
  ownerLabel,
  sameDeck,
  statTotal,
  turnLabel,
  recordDate,
  fmtNum,
} from './model.ts';
import { DeckSkillRow } from './DeckSkills.tsx';
import { GimmickCards } from './Gimmicks.tsx';
import { MyEventDialog, MyEventView, MyEventsList } from './MyEvents.tsx';
import { DeckDialog } from './DeckDialog.tsx';
import {
  activeId,
  assignEvent,
  assignHint,
  canSendBudget,
  canSendFactors,
  closeSession,
  endSession,
  ended,
  frames,
  liveDiag,
  live,
  markEvent,
  openSession,
  overlayState,
  pauseLive,
  paused,
  records,
  myEvents,
  rejectEntry,
  removeSession,
  screenKind,
  sendFactors,
  sendToBudget,
  setClickThrough,
  setHint,
  setTurn,
  startLive,
  startSession,
  state,
  stopLive,
  toggleOverlay,
  editDeck,
  myEventDraft,
  requestSaveEvent,
  closeSaveEvent,
  saveEventOpen,
  myEventIndex,
  gimmickNow,
  rolledFrom,
  undoRollover,
  linkParents,
} from './state.ts';
import './training.css';

type Tab = 'progress' | 'hints' | 'events' | 'helper' | 'records' | 'mine';

export default function TrainingPage(_props: FeaturePageProps) {
  const platform = usePlatform();
  const [tab, setTab] = useState<Tab>('progress');
  const [deckOpen, setDeckOpen] = useState<'new' | 'edit' | null>(null);
  const [picker, setPicker] = useState(false);
  useEffect(() => void loadBase(), []);
  // 이벤트 화면이 뜨면 선택지 탭으로(사용자가 기록 탭을 보고 있지 않을 때)
  useEffect(() => {
    if (screenKind.value === 'training-event' && tab !== 'records') setTab('helper');
  }, [screenKind.value]);
  // 오버레이·버블의 [이 이벤트 저장](TRN-10): 이벤트 선택지 탭에서 대화상자를 연다
  useEffect(() => {
    if (saveEventOpen.value) setTab('helper');
  }, [saveEventOpen.value]);

  const hasSession = !!activeId.value;
  const canCapture = !!platform.capture;
  const canOverlay = !!platform.overlay;

  const connect = async (start: () => Promise<FrameSource | null>) => {
    try {
      const src = await start();
      if (src) await startLive(src);
    } catch {
      toast.error(m.live.failed);
    }
  };
  const onConnect = () => {
    if (!platform.capture) return;
    if (platform.capture.picker === 'app') setPicker(true);
    else void connect(() => platform.capture!.start());
  };
  const onVideo = async () => {
    const [file] = await platform.files.open({
      filters: [{ name: '영상', extensions: ['mp4', 'webm', 'mkv', 'mov'] }],
    });
    if (file) await connect(async () => videoFileSource(file, { fps: 2 }));
  };

  const actions = hasSession ? (
    <>
      {canCapture &&
        (live.value ? (
          <Button icon="close" onClick={stopLive}>
            {m.disconnect}
          </Button>
        ) : (
          <Button variant="primary" icon="activity" onClick={onConnect}>
            {m.connect}
          </Button>
        ))}
      {canOverlay && (
        <Button
          icon="external"
          variant={overlayState.value.open ? 'primary' : 'secondary'}
          onClick={() => void toggleOverlay(!overlayState.value.open)}
        >
          {overlayState.value.open ? m.overlayClose : m.overlayOpen}
        </Button>
      )}
    </>
  ) : // 세션이 없을 때 [+ 육성 시작]은 빈 상태 안에 하나만 둔다(UI 점검 #24)
  null;

  return (
    <div class="training-page">
      <PageHeader title={m.title} actions={actions} />
      {hasSession ? (
        <>
          <LiveBar onVideo={onVideo} canCapture={canCapture} />
          <SessionHeader onEditDeck={() => setDeckOpen('edit')} />
          {gimmickNow.value.length > 0 && (
            <Panel>
              <GimmickCards cards={gimmickNow.value} />
            </Panel>
          )}
          <Tabs<Tab>
            label={m.title}
            value={tab}
            onChange={setTab}
            items={[
              { value: 'progress', label: m.tabs.progress },
              { value: 'hints', label: m.tabs.hints },
              { value: 'events', label: m.tabs.events },
              { value: 'helper', label: m.tabs.helper },
              { value: 'records', label: m.tabs.records },
              { value: 'mine', label: m.tabs.mine },
            ]}
          >
            {tab === 'progress' && <ProgressTab />}
            {tab === 'hints' && <HintsTab />}
            {tab === 'events' && <EventsTab onEditDeck={() => setDeckOpen('edit')} />}
            {tab === 'helper' && <HelperTab />}
            {tab === 'records' && <RecordsTab />}
            {tab === 'mine' && <MyEventsList />}
          </Tabs>
        </>
      ) : (
        <>
          <EmptyState
            icon="activity"
            title={m.empty}
            action={
              <Button variant="primary" icon="plus" onClick={() => setDeckOpen('new')}>
                {m.start}
              </Button>
            }
          />
          {/* 기록·내 이벤트는 있을 때만(빈 상태 겹침 방지, UI 점검 #24) */}
          {records.value.length > 0 && <RecordsTab />}
          {myEvents.value.length > 0 && <MyEventsList />}
        </>
      )}
      {/* 이벤트 저장(TRN-10): 탭·분기 밖에 두어 대상 이벤트가 그대로인 동안만 열린다(넘어가면 state가 닫음) */}
      <MyEventDialog
        open={saveEventOpen.value}
        draft={myEventDraft.value}
        onClose={closeSaveEvent}
      />
      <DeckDialog
        open={deckOpen !== null}
        initial={deckOpen === 'edit' ? state.value.deck : null}
        onClose={() => setDeckOpen(null)}
        onSave={(deck, links) => {
          if (deckOpen === 'edit') {
            editDeck(deck);
            linkParents(links);
          } else void startSession(deck).then(() => linkParents(links));
          setDeckOpen(null);
        }}
      />
      <SourcePicker
        open={picker}
        onClose={() => setPicker(false)}
        onPick={(s) => {
          setPicker(false);
          void connect(() => platform.capture!.start(s.id, { label: s.name }));
        }}
      />
    </div>
  );
}

function LiveBar({ onVideo, canCapture }: { onVideo: () => void; canCapture: boolean }) {
  void canCapture;
  const on = !!live.value;
  const platform = usePlatform();
  return (
    <div class="training-bar">
      <Badge
        tone={on ? (paused.value ? 'warn' : 'ok') : 'neutral'}
        icon={on ? (paused.value ? 'warning' : 'success') : 'info'}
      >
        {on ? (paused.value ? m.live.paused : m.live.on) : m.live.off}
      </Badge>
      {on && <span class="uma-muted">{frames.value}</span>}
      {/* 개발 중 기능: 판정 진단 한 줄(원본 → 게임 영역 · 화면 종류 · 프로필 · 후보 탐침) */}
      {on && liveDiag.value && (
        <span class="uma-muted uma-num training-bar__diag">{liveDiag.value}</span>
      )}
      <HelpIcon label={m.live.privacy}>{m.live.privacy}</HelpIcon>
      {ended.value && (
        <Badge tone="warn" icon="warning">
          {m.live.ended}
        </Badge>
      )}
      {rolledFrom.value && (
        <span class="training-bar__switch" role="status">
          <Badge tone="accent" icon="info">
            {m.live.newRun}
          </Badge>
          <Button size="sm" variant="ghost" onClick={() => void undoRollover()}>
            {m.live.undoNewRun}
          </Button>
        </span>
      )}
      <span class="training-spacer" />
      {on && (
        <Button size="sm" variant="ghost" onClick={() => pauseLive(!paused.value)}>
          {paused.value ? m.resume : m.pause}
        </Button>
      )}
      {!on && (
        <Button size="sm" variant="ghost" icon="upload" onClick={onVideo}>
          {m.video}
        </Button>
      )}
      {overlayState.value.open && (
        <span class="training-bar__switch">
          <Switch
            checked={overlayState.value.clickThrough}
            onChange={(v) => void setClickThrough(v)}
            label={m.clickThrough}
          />
          <HelpIcon label={m.clickThrough}>{m.clickThroughHelp(platform.kind)}</HelpIcon>
        </span>
      )}
      {!state.value.ended && (
        <Button size="sm" variant="ghost" icon="check" onClick={endSession}>
          {m.end}
        </Button>
      )}
      <IconButton icon="close" label={m.records.open} onClick={() => void closeSession()} />
    </div>
  );
}

function SessionHeader({ onEditDeck }: { onEditDeck: () => void }) {
  const s = state.value;
  const t = latestTurn(s);
  return (
    <Panel class="training-head">
      <div class="training-head__deck">
        {/* 덱 줄(TRN-09): 칸을 누르면 그 카드·인자의 스킬. 덱 고치기는 옆 단추 */}
        <DeckSkillRow />
        <IconButton icon="deck" size="sm" label={m.deck.edit} onClick={onEditDeck} />
        {s.ended && <Badge tone="neutral">{m.records.ended}</Badge>}
      </div>
      <StatRow>
        <Stat
          label={m.turn}
          value={turnLabel(t?.turn) ?? '—'}
          hint={t?.turnsLeft != null ? `${m.turnsLeft} ${t.turnsLeft}` : undefined}
        />
        {STAT_KEYS.map((k, i) => (
          <Stat key={k} label={m.stats[i]!} value={fmtNum(t?.stats[i])} />
        ))}
        <Stat label={m.skillPt} value={fmtNum(t?.skillPt)} unit="Pt" accent />
        <Stat label="의욕" value={t?.mood ? m.mood[t.mood] : '—'} />
      </StatRow>
      <CourseRail
        label={m.timeline.chart}
        length={75}
        start={0}
        step={24}
        format={(v) => (v >= 72 ? m.years[3] : (m.years[Math.floor(v / 24)] ?? ''))}
        current={t?.turn ?? undefined}
      />
    </Panel>
  );
}

// ── 진행 ────────────────────────────────────────────────────────────────────

function ProgressTab() {
  const rows = timeline(state.value);
  const [stat, setStat] = useState<string>('total');
  const [edit, setEdit] = useState<TimelineRow | null>(null);
  const profile = activeGoalProfile.value;
  const t = latestTurn(state.value);
  const progress = profile && t ? statProgress(t.stats, profile.statProfile.weights) : null;
  const series = rows.map((r) =>
    stat === 'total' ? (statTotal(r.stats) ?? 0) : (r.stats[Number(stat)] ?? 0),
  );
  const columns: Column<TimelineRow>[] = [
    { key: 'turn', header: m.turn, cell: (r) => turnLabel(r.turn), sortValue: (r) => r.turn },
    ...STAT_KEYS.map((k, i) => ({
      key: k,
      header: m.statsShort[i]!,
      numeric: true,
      cell: (r: TimelineRow) => (
        <span>
          {fmtNum(r.stats[i])}
          {r.delta[i] ? (
            <span class="uma-muted"> {r.delta[i]! > 0 ? `+${r.delta[i]}` : r.delta[i]}</span>
          ) : null}
        </span>
      ),
    })),
    { key: 'pt', header: m.skillPt, numeric: true, cell: (r) => fmtNum(r.skillPt) },
    {
      key: 'action',
      header: m.timeline.action,
      cell: (r) =>
        !r.action || r.action.kind === 'unknown'
          ? m.timeline.unknown
          : r.action.kind === 'rest'
            ? m.timeline.rest
            : m.timeline.train(m.stats[STAT_KEYS.indexOf(r.action.stat)]!),
    },
    {
      key: 'edit',
      header: <span class="uma-visually-hidden">{m.timeline.edit}</span>,
      cell: (r) => (
        <IconButton icon="sliders" size="sm" label={m.timeline.edit} onClick={() => setEdit(r)} />
      ),
    },
  ];
  return (
    <div class="training-stack">
      {rows.length > 1 && (
        <Panel>
          <div class="training-bar">
            <Segmented
              label={m.timeline.chart}
              value={stat}
              onChange={setStat}
              items={[
                { value: 'total', label: '합계' },
                ...m.statsShort.map((s, i) => ({ value: String(i), label: s })),
              ]}
            />
          </div>
          <Chart
            label={`${m.timeline.chart}: ${rows.length}턴`}
            labels={rows.map((r) => String(r.turn))}
            series={[{ name: stat === 'total' ? '합계' : m.stats[Number(stat)]!, data: series }]}
            height={160}
          />
        </Panel>
      )}
      {progress && (
        <Panel>
          <div class="training-bar">
            <strong>{m.timeline.goal}</strong>
            <HelpIcon label={m.timeline.goal}>{m.timeline.goalHelp}</HelpIcon>
          </div>
          <div class="training-goal">
            {progress.map((p, i) => (
              <ProgressBar
                key={p.stat}
                label={m.stats[i]}
                value={p.value ?? 0}
                max={Math.max(1, p.targetValue ?? 1, p.value ?? 0)}
                valueText={`${p.value ?? '—'} / ${p.targetValue ?? '—'}`}
              />
            ))}
          </div>
        </Panel>
      )}
      <Table
        columns={columns}
        rows={[...rows].reverse()}
        rowKey={(r) => String(r.turn)}
        caption={m.tabs.progress}
        empty={<EmptyState icon="activity" title={m.noTurn} />}
      />
      <FactorsPanel />
      <TurnEditor row={edit} onClose={() => setEdit(null)} />
    </div>
  );
}

function TurnEditor({ row, onClose }: { row: TimelineRow | null; onClose: () => void }) {
  const [vals, setVals] = useState<string[]>([]);
  useEffect(() => {
    if (row)
      setVals([
        ...row.stats.map((v) => (v == null ? '' : String(v))),
        row.skillPt == null ? '' : String(row.skillPt),
      ]);
  }, [row]);
  if (!row) return null;
  const num = (s: string | undefined) => (s && /^\d+$/.test(s) ? Number(s) : null);
  return (
    <Dialog
      open
      onClose={onClose}
      title={`${turnLabel(row.turn)} ${m.timeline.edit}`}
      size="sm"
      footer={
        <Button
          variant="primary"
          onClick={() => {
            setTurn(row.turn, vals.slice(0, 5).map(num), num(vals[5]));
            onClose();
          }}
        >
          {m.deck.apply}
        </Button>
      }
    >
      <div class="training-form">
        {[...m.stats, m.skillPt].map((label, i) => (
          <label key={label} class="training-form__row">
            <span>{label}</span>
            <Input
              value={vals[i] ?? ''}
              onChange={(v) =>
                setVals((x) => x.map((y, k) => (k === i ? v.replace(/\D/g, '') : y)))
              }
              inputMode="numeric"
            />
          </label>
        ))}
      </div>
    </Dialog>
  );
}

function FactorsPanel() {
  const factors = state.value.factors.filter((f) => f.name);
  if (!factors.length) return null;
  const color = (c: string | null) =>
    c === 'blue' || c === 'red' || c === 'green' || c === 'white' ? c : undefined;
  return (
    <Panel>
      <div class="training-bar">
        <strong>{m.factors.title}</strong>
        <span class="training-spacer" />
        {canSendFactors() && (
          <Button
            size="sm"
            onClick={() =>
              void sendFactors().then(
                (ok) => ok && toast.success(m.factors.sent),
                () => toast.error(m.factors.send),
              )
            }
          >
            {m.factors.send}
          </Button>
        )}
      </div>
      <ChipGroup label={m.factors.title}>
        {factors.map((f) => {
          const fc = color(f.color);
          return (
            <Chip key={f.key} {...(fc ? { factor: fc } : {})}>
              {f.name} {f.stars ? '★'.repeat(f.stars) : ''}
            </Chip>
          );
        })}
      </ChipGroup>
    </Panel>
  );
}

// ── 힌트 ────────────────────────────────────────────────────────────────────

function HintsTab() {
  const profile = activeGoalProfile.value;
  const rows = hintRows(state.value, skills.value, { tiers: tiers.value }).sort((a, b) => {
    const ga = isImportant(gradeOf(profile, a.skillId));
    const gb = isImportant(gradeOf(profile, b.skillId));
    return Number(gb) - Number(ga) || b.hintLv - a.hintLv;
  });
  const [adding, setAdding] = useState(false);
  const columns: Column<HintRow>[] = [
    {
      key: 'name',
      header: m.hints.skill,
      sortValue: (r) => r.name,
      cell: (r) => (
        <span class="training-cell">
          {r.name}
          {r.uncertain && (
            <Badge tone="warn" icon="warning">
              {m.hints.check}
            </Badge>
          )}
          {r.manual && <Badge tone="neutral">{m.hints.manual}</Badge>}
        </span>
      ),
    },
    {
      key: 'lv',
      header: m.hints.lv,
      numeric: true,
      sortValue: (r) => r.hintLv,
      cell: (r) => (
        <span class="training-stepper">
          <IconButton
            icon="minus"
            size="sm"
            label={`${r.name} -1`}
            onClick={() => setHint(r.skillId, r.hintLv - 1)}
          />
          <strong>{r.hintLv}</strong>
          <IconButton
            icon="plus"
            size="sm"
            label={`${r.name} +1`}
            disabled={r.hintLv >= 5}
            onClick={() => setHint(r.skillId, r.hintLv + 1)}
          />
        </span>
      ),
    },
    {
      key: 'cost',
      header: (
        <span class="training-cell">
          {m.hints.cost}
          <HelpIcon label={m.hints.cost}>{m.hints.costHelp}</HelpIcon>
        </span>
      ),
      numeric: true,
      sortValue: (r) => r.cost ?? 0,
      cell: (r) => fmtNum(r.cost),
    },
    {
      key: 'grade',
      header: m.hints.grade,
      sortValue: (r) =>
        ['required', 'core', 'nice', 'none'].indexOf(gradeOf(profile, r.skillId) ?? 'none'),
      cell: (r) => {
        const g = gradeOf(profile, r.skillId);
        return g && g !== 'none' ? (
          <Badge tone={isImportant(g) ? 'accent' : 'neutral'}>{m.grades[g]}</Badge>
        ) : (
          '—'
        );
      },
    },
  ];
  return (
    <div class="training-stack">
      <div class="training-bar">
        <Button size="sm" icon="plus" onClick={() => setAdding(true)}>
          {m.hints.add}
        </Button>
        <span class="training-spacer" />
        {canSendBudget() && rows.length > 0 && (
          <>
            <Button
              size="sm"
              onClick={() => void sendToBudget(false).catch(() => toast.error(m.hints.plan))}
            >
              {m.hints.plan}
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() =>
                void sendToBudget(true).then(
                  (n) => n && toast.success(m.hints.budgetDone(n)),
                  () => toast.error(m.hints.budget),
                )
              }
            >
              {m.hints.budget}
            </Button>
          </>
        )}
      </div>
      {canSendBudget() && <BudgetPlanPanel />}
      <Table
        columns={columns}
        rows={rows}
        rowKey={(r) => r.skillId}
        caption={m.tabs.hints}
        empty={<EmptyState icon="star" title={m.hints.empty} />}
      />
      <Unresolved kind="hint" />
      <SkillPickDialog
        open={adding}
        onClose={() => setAdding(false)}
        onPick={(id) => {
          setHint(id, (state.value.hints[id]?.hintLv ?? 0) + 1);
          setAdding(false);
        }}
      />
    </div>
  );
}

/** 구입장(T13) 추천: 힌트를 open:false로 보낸 뒤 budgetPlan selector로 읽는다 */
function BudgetPlanPanel() {
  const plan = budgetPlan.value;
  if (!plan || (!plan.picks.length && !plan.error)) return null;
  return (
    <Panel>
      <div class="training-bar">
        <strong>{m.hints.planTitle}</strong>
        <span class="uma-muted">{m.hints.planPoints(plan.cost, plan.remaining)}</span>
        {!plan.balanceMet && (
          <Badge tone="warn" icon="warning">
            {m.hints.planBalance}
          </Badge>
        )}
        {plan.error && (
          <Badge tone="warn" icon="warning">
            {m.hints.planError}
          </Badge>
        )}
      </div>
      <ChipGroup label={m.hints.planTitle}>
        {plan.picks.map((p) => (
          <Chip key={p.skillId} {...(p.why === 'required' ? { icon: 'star' as const } : {})}>
            {p.name} {fmtNum(p.cost)}
          </Chip>
        ))}
      </ChipGroup>
    </Panel>
  );
}

function SkillPickDialog({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (id: string) => void;
}) {
  const options = useMemo(() => {
    const ids = new Set<string>();
    // 덱 이벤트가 주는 힌트 스킬을 먼저
    for (const o of deckEvents.value ? remainingEvents(state.value, deckEvents.value.index) : [])
      for (const e of o.events) for (const h of e.hints) if (h.skillId) ids.add(h.skillId);
    return [...ids]
      .map((id) => skills.value?.byId(id))
      .filter((s): s is NonNullable<typeof s> => !!s)
      .map((s) => ({ value: s.id, label: s.name }));
  }, [open, deckEvents.value]);
  return (
    <Dialog open={open} onClose={onClose} title={m.review.skillPick} size="md">
      <Picker
        label={m.review.skillPick}
        options={options}
        value={null}
        onChange={onPick}
        mode="inline"
        autoFocus
      />
    </Dialog>
  );
}

// ── 확인 필요(대조 못 한 인식) ─────────────────────────────────────────────

function Unresolved({ kind }: { kind: 'event' | 'hint' }) {
  const list = state.value.unresolved.filter((u) =>
    kind === 'hint' ? u.kind !== 'event' : u.kind === 'event',
  );
  const [target, setTarget] = useState<string | null>(null);
  if (!list.length) return null;
  return (
    <Panel>
      <div class="training-bar">
        <Badge tone="warn" icon="warning">
          {m.review.title}
        </Badge>
      </div>
      <ul class="training-rows">
        {list.map((u) => (
          <li key={u.key} class="training-row">
            <span class="training-row__main">{u.text}</span>
            <Button size="sm" variant="ghost" onClick={() => setTarget(u.key)}>
              {kind === 'event' ? m.review.eventPick : m.review.skillPick}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => rejectEntry(u.key)}>
              {m.review.reject}
            </Button>
          </li>
        ))}
      </ul>
      {kind === 'event' ? (
        <EventPickDialog
          open={!!target}
          onClose={() => setTarget(null)}
          onPick={(id) => {
            if (target) assignEvent(target, id);
            setTarget(null);
          }}
        />
      ) : (
        <SkillPickDialog
          open={!!target}
          onClose={() => setTarget(null)}
          onPick={(id) => {
            if (target) assignHint(target, id);
            setTarget(null);
          }}
        />
      )}
    </Panel>
  );
}

function EventPickDialog({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (id: string) => void;
}) {
  const idx = deckEvents.value?.index;
  const options = useMemo(
    () =>
      (idx?.all ?? []).map((e) => ({
        value: e.event.id,
        label: e.event.step ? `${e.event.nameKo} (${e.event.step})` : e.event.nameKo,
        description: ownerLabel(e.owner, names),
      })),
    [idx],
  );
  return (
    <Dialog open={open} onClose={onClose} title={m.review.eventPick} size="md">
      <Picker
        label={m.review.eventPick}
        options={options}
        value={null}
        onChange={onPick}
        mode="inline"
        autoFocus
      />
    </Dialog>
  );
}

// ── 남은 이벤트 ─────────────────────────────────────────────────────────────

function EventsTab({ onEditDeck }: { onEditDeck: () => void }) {
  const d = deckEvents.value;
  const deck = state.value.deck;
  if (!deck.trainee && !deck.supports.some(Boolean))
    return (
      <EmptyState
        icon="cards"
        title={m.events.noDeck}
        action={<Button onClick={onEditDeck}>{m.deck.edit}</Button>}
      />
    );
  if (!d) return <ProgressBar label={m.tabs.events} />;
  const owners = remainingEvents(state.value, d.index);
  return (
    <div class="training-stack">
      {owners.map((o) => (
        <OwnerBlock key={o.owner.kind === 'support' ? `s${o.owner.slot}` : o.owner.kind} o={o} />
      ))}
      {!owners.length && <EmptyState icon="info" title={m.events.noData} />}
      <Unresolved kind="event" />
      {d.attribution && <p class="uma-muted">{d.attribution}</p>}
    </div>
  );
}

function OwnerBlock({ o }: { o: OwnerEvents }) {
  const profile = activeGoalProfile.value;
  const [open, setOpen] = useState(o.owner.kind === 'support');
  const important = o.remainingHintSkills.filter((id) => isImportant(gradeOf(profile, id))).length;
  return (
    <Panel>
      <button
        type="button"
        class="training-owner"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {o.owner.kind === 'support' && (
          <ImageCard
            alt=""
            src={assetUrl('supports', o.owner.id, 32, ASSET_BASE)}
            size={32}
            ratio={0.75}
          />
        )}
        <strong class="training-row__main">{ownerLabel(o.owner, names)}</strong>
        {important > 0 && (
          <Badge tone="accent" icon="star">
            {m.events.important} {important}
          </Badge>
        )}
        <Badge tone={o.remaining ? 'neutral' : 'ok'}>
          {m.events.remaining(o.remaining, o.total)}
        </Badge>
      </button>
      {open && (
        <ul class="training-rows">
          {o.events.map((e) => (
            <li key={e.id} class="training-row">
              <Checkbox
                checked={e.seen}
                onChange={(v) => markEvent(e.id, v)}
                label={
                  <span class={e.seen ? 'uma-muted' : ''}>
                    {e.nameKo}
                    {e.step ? ` (${e.step})` : ''}
                  </span>
                }
              />
              <span class="training-spacer" />
              {e.hints.map((h) => {
                const g = gradeOf(profile, h.skillId);
                return (
                  <Chip
                    key={h.skillId ?? h.name}
                    {...(isImportant(g) ? { icon: 'star' as const } : {})}
                  >
                    {h.name}
                  </Chip>
                );
              })}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// ── 이벤트 선택지 도우미 ───────────────────────────────────────────────────

function HelperTab() {
  const s = state.value;
  const d = deckEvents.value;
  const cur = s.current;
  const profile = activeGoalProfile.value;
  const [pick, setPick] = useState(false);
  if (!cur) return <EmptyState icon="info" title={m.helper.none} />;
  const ev = cur.eventId && d ? d.index.byId(cur.eventId) : null;
  // 데이터에 없고 내 기록(TRN-10)으로 맞춘 이벤트
  const mine = !ev && cur.myEventId ? myEventIndex.value.byId(cur.myEventId) : undefined;
  if (mine) return <MyEventView ev={mine} />;
  if (!ev)
    return (
      <>
        <EmptyState
          icon="warning"
          title={`${m.helper.unmatched}: ${cur.title ?? ''}`}
          action={
            <span class="training-bar">
              {/* 처음 보는 이벤트 기록(TRN-10): 자동 저장하지 않고 사용자가 누를 때만 */}
              {myEventDraft.value && (
                <Button variant="primary" icon="plus" onClick={() => requestSaveEvent()}>
                  {m.myEvents.saveThis}
                </Button>
              )}
              <Button onClick={() => setPick(true)}>{m.helper.pick}</Button>
            </span>
          }
        />
        <EventPickDialog
          open={pick}
          onClose={() => setPick(false)}
          onPick={(id) => {
            assignEvent(cur.key, id);
            setPick(false);
          }}
        />
      </>
    );
  const others =
    d && cur.title ? matchEventTitle(d.index, cur.title).filter((x) => x.id !== ev.event.id) : [];
  return (
    <div class="training-stack">
      <div class="training-bar">
        <strong>{ev.event.nameKo}</strong>
        <Badge tone="neutral">{ownerLabel(ev.owner, names)}</Badge>
        {others.length > 0 && (
          <Badge tone="warn" icon="warning">
            {m.review.title}
          </Badge>
        )}
        <span class="training-spacer" />
        <Button size="sm" variant="ghost" onClick={() => setPick(true)}>
          {m.helper.pick}
        </Button>
      </div>
      <ul class="training-rows">
        {ev.event.choices.map((c) => {
          const sum = summarizeChoice(c);
          const effects = describeChoice(sum);
          return (
            <li key={c.index} class="training-choice">
              <span class="training-choice__label">
                <strong>{c.label ?? m.helper.choice(c.index)}</strong>
                {sum.branched && <Badge tone="neutral">{m.helper.branched}</Badge>}
              </span>
              <ChipGroup label={c.label ?? m.helper.choice(c.index)}>
                {effects.map((t) => {
                  const hint = sum.hints.find((h) => t.includes(h.name));
                  const imp = hint && isImportant(gradeOf(profile, hint.skillId));
                  return (
                    <Chip key={t} {...(imp ? { icon: 'star' as const } : {})}>
                      {t}
                    </Chip>
                  );
                })}
              </ChipGroup>
            </li>
          );
        })}
      </ul>
      {d?.attribution && <p class="uma-muted">{d.attribution}</p>}
      <EventPickDialog
        open={pick}
        onClose={() => setPick(false)}
        onPick={(id) => {
          assignEvent(cur.key, id);
          setPick(false);
        }}
      />
    </div>
  );
}

// ── 기록 목록 ───────────────────────────────────────────────────────────────

function RecordsTab() {
  const [same, setSame] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const current = records.value.find((r) => r.id === activeId.value);
  const list =
    same && current
      ? records.value.filter((r) => sameDeck(r.summary, current.summary))
      : records.value;
  type R = (typeof list)[number];
  const columns: Column<R>[] = [
    {
      key: 'date',
      header: m.records.date,
      sortValue: (r) => r.createdAt,
      cell: (r) => recordDate(r.createdAt),
    },
    {
      key: 'trainee',
      header: m.records.trainee,
      cell: (r) => (
        <span class="training-cell">
          {r.summary.trainee ? (names.card(r.summary.trainee) ?? m.unknownCard) : '—'}
          {r.id === activeId.value && <Badge tone="accent">{m.records.current}</Badge>}
          {r.summary.ended && <Badge tone="neutral">{m.records.ended}</Badge>}
        </span>
      ),
    },
    {
      key: 'turn',
      header: m.records.turn,
      cell: (r) => turnLabel(r.summary.lastTurn) ?? '—',
      sortValue: (r) => r.summary.lastTurn ?? 0,
    },
    {
      key: 'total',
      header: m.records.total,
      numeric: true,
      sortValue: (r) => statTotal(r.summary.stats) ?? 0,
      cell: (r) => statTotal(r.summary.stats) ?? '—',
    },
    {
      key: 'hints',
      header: m.records.hints,
      numeric: true,
      sortValue: (r) => r.summary.hints,
      cell: (r) => r.summary.hints,
    },
    {
      key: 'act',
      header: <span class="uma-visually-hidden">{m.records.remove}</span>,
      cell: (r) => (
        <IconButton
          icon="trash"
          size="sm"
          label={m.records.remove}
          onClick={() => setRemoving(r.id)}
        />
      ),
    },
  ];
  if (!records.value.length) return <EmptyState icon="archive" title={m.records.empty} />;
  return (
    <div class="training-stack">
      {current && (
        <ChipGroup label={m.records.sameDeck}>
          <Chip selected={same} onClick={() => setSame(!same)}>
            {m.records.sameDeck}
          </Chip>
        </ChipGroup>
      )}
      <Table
        columns={columns}
        rows={list}
        rowKey={(r) => r.id}
        caption={m.tabs.records}
        selectedKey={activeId.value}
        onRowClick={(r) => void openSession(r.id)}
      />
      <Dialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={m.records.removeConfirm}
        size="sm"
        footer={
          <Button
            variant="danger"
            onClick={() => {
              if (removing) void removeSession(removing);
              setRemoving(null);
            }}
          >
            {m.records.remove}
          </Button>
        }
      />
    </div>
  );
}

// ── 창 고르기 ───────────────────────────────────────────────────────────────

function SourcePicker({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (s: CaptureSourceInfo) => void;
}) {
  const platform = usePlatform();
  const [list, setList] = useState<CaptureSourceInfo[] | null>(null);
  useEffect(() => {
    if (!open || !platform.capture) return;
    setList(null);
    void platform.capture.listSources().then(setList, () => setList([]));
  }, [open]);
  return (
    <Dialog open={open} onClose={onClose} title={m.live.pickTitle} size="lg">
      {list && !list.length && <EmptyState icon="activity" title={m.live.pickEmpty} />}
      {!list && <ProgressBar label={m.live.pickTitle} />}
      <div class="training-sources" role="list">
        {(list ?? []).map((s) => (
          <button
            key={s.id}
            type="button"
            role="listitem"
            class="training-source uma-panel"
            onClick={() => onPick(s)}
          >
            {s.thumbnail ? (
              <img src={s.thumbnail} alt="" />
            ) : (
              <span class="training-source__blank" />
            )}
            <span>{s.name}</span>
            {s.remembered && <Badge tone="accent">기억한 창</Badge>}
          </button>
        ))}
      </div>
    </Dialog>
  );
}
