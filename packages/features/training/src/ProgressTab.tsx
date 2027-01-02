import { activeGoalProfile } from '@uma/feature-goal/selectors';
import {
  latestTurn,
  STAT_KEYS,
  statProgress,
  timeline,
  type TimelineRow,
} from '@uma/domain/training';
import {
  Badge,
  Button,
  Chart,
  Chip,
  ChipGroup,
  Dialog,
  EmptyState,
  HelpIcon,
  IconButton,
  Input,
  Notice,
  Panel,
  ProgressBar,
  Segmented,
  Table,
  toast,
  type Column,
} from '@uma/ui';
import { useState } from 'preact/hooks';
import { m } from './messages.ts';
import { fmtNum, snapshotLabel, statTotal } from './model.ts';
import { SkydiveAssistCard } from './SkydiveAssistCard.tsx';
import { TurnStats } from './TurnStats.tsx';
import { names } from './data.ts';
import {
  canSendFactors,
  results,
  resultSent,
  resultTrainee,
  sendFactors,
  sendState,
} from './result-factors.ts';
import { setTurn, state } from './state.ts';

const timelineColumns = (onEdit: (r: TimelineRow) => void): Column<TimelineRow>[] => [
  { key: 'turn', header: m.turn, cell: (r) => snapshotLabel(r), sortValue: (r) => r.turn },
  ...STAT_KEYS.map((k, i) => ({
    key: k,
    header: m.statsShort[i]!,
    numeric: true,
    cell: (r: TimelineRow) => (
      <span>
        {fmtNum(r.stats[i])}
        {r.delta[i] ? (
          <span class="uma-muted training-delta">
            {' '}
            {r.delta[i]! > 0 ? `+${r.delta[i]}` : r.delta[i]}
          </span>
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
        : r.action.kind !== 'train'
          ? m.timeline[r.action.kind]
          : m.timeline.train(m.stats[STAT_KEYS.indexOf(r.action.stat)]!),
  },
  {
    key: 'edit',
    header: <span class="uma-visually-hidden">{m.timeline.edit}</span>,
    cell: (r) => (
      <IconButton icon="sliders" size="sm" label={m.timeline.edit} onClick={() => onEdit(r)} />
    ),
  },
];

/** 진행 탭: 지금 스탯, 스탯 그래프, 목표 비중, 턴 표(고치기), 결과 인자 */
export function ProgressTab() {
  const rows = timeline(state.value);
  // 고른 스탯은 탭이 기억한다(새 육성으로 넘어가 그래프가 잠깐 없어져도 그대로)
  const [stat, setStat] = useState<string>('total');
  const [edit, setEdit] = useState<TimelineRow | null>(null);
  return (
    <div class="training-stack">
      <TurnStats />
      {rows.length > 1 && <StatChart rows={rows} stat={stat} onStat={setStat} />}
      <GoalProgress />
      <SkydiveAssistCard />
      <Table
        columns={timelineColumns(setEdit)}
        rows={[...rows].reverse()}
        rowKey={(r) => String(r.turn)}
        caption={m.tabs.progress}
        empty={<EmptyState icon="activity" title={m.noTurn} />}
      />
      <FactorsPanel />
      {edit && <TurnEditor row={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

/** 스탯 변화 그래프: 합계 또는 스탯 하나 */
function StatChart({
  rows,
  stat,
  onStat,
}: {
  rows: readonly TimelineRow[];
  stat: string;
  onStat: (stat: string) => void;
}) {
  const series = rows.map((r) =>
    stat === 'total' ? (statTotal(r.stats) ?? 0) : (r.stats[Number(stat)] ?? 0),
  );
  return (
    <Panel>
      <div class="training-bar">
        <Segmented
          label={m.timeline.chart}
          value={stat}
          onChange={onStat}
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
  );
}

/** 목표 프로필의 스탯 비중과 지금 스탯 비교(목표나 턴이 없으면 숨김) */
function GoalProgress() {
  const profile = activeGoalProfile.value;
  const t = latestTurn(state.value);
  if (!profile || !t) return null;
  return (
    <Panel>
      <div class="training-bar">
        <strong>{m.timeline.goal}</strong>
        <HelpIcon label={m.timeline.goal}>{m.timeline.goalHelp}</HelpIcon>
      </div>
      <div class="training-goal">
        {statProgress(t.stats, profile.statProfile.weights).map((p, i) => (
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
  );
}

/** 그 턴의 스탯·스킬 Pt 고치기 */
function TurnEditor({ row, onClose }: { row: TimelineRow; onClose: () => void }) {
  const [vals, setVals] = useState<string[]>(() =>
    [...row.stats, row.skillPt].map((v) => (v == null ? '' : String(v))),
  );
  const num = (s: string | undefined) => (s && /^\d+$/.test(s) ? Number(s) : null);
  return (
    <Dialog
      open
      onClose={onClose}
      title={`${snapshotLabel(row)} ${m.timeline.edit}`}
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

const factorColor = (c: string | null) =>
  c === 'blue' || c === 'red' || c === 'green' || c === 'white' ? c : undefined;

/** 읽은 결과 인자와 [인자 평가에 등록]. 여러 우마무스메를 봤으면 사람마다 하나씩 */
function FactorsPanel() {
  const { people, dropped } = results.value;
  if (!people.length) return null;
  const trainee = resultTrainee.value;
  const done = resultSent.value;
  const send = async (rows: (typeof people)[number]) => {
    try {
      const r = await sendFactors(rows);
      if (!r) return;
      if (r === 'sent') toast.success(m.factors.sent);
      else toast.show(m.factors.unlinked, { tone: 'warning' });
    } catch {
      toast.error(m.factors.failed);
    }
  };
  return (
    <Panel>
      <div class="training-stack">
        <div class="training-bar">
          <strong>{m.factors.title}</strong>
          {trainee && <span class="uma-muted">{names.card(trainee)}</span>}
          {done && (
            <Badge tone="ok" icon="check">
              {m.factors.done}
            </Badge>
          )}
        </div>
        {trainee && people.length > 1 && !done && <Notice>{m.factors.several}</Notice>}
        {people.map((rows) => (
          <div key={rows[0]!.key} class="training-bar">
            <ChipGroup label={m.factors.title}>
              {rows.map((f) => {
                const fc = factorColor(f.color);
                return (
                  <Chip key={f.key} {...(fc ? { factor: fc } : {})}>
                    {f.name} {f.stars ? '★'.repeat(f.stars) : ''}
                  </Chip>
                );
              })}
            </ChipGroup>
            <span class="training-spacer" />
            {canSendFactors() && !done && (
              <Button
                size="sm"
                disabled={sendState.value === 'sending' || !rows.some((f) => f.stars)}
                onClick={() => void send(rows)}
              >
                {m.factors.send}
              </Button>
            )}
          </div>
        ))}
        {dropped > 0 && <span class="uma-muted">{m.factors.dropped(dropped)}</span>}
      </div>
    </Panel>
  );
}
