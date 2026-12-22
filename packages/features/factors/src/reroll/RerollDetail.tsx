import { useMemo, useState } from 'preact/hooks';
import { navigate, persisted } from '@uma/runtime';
import { FACTOR_LIMITS, type FactorReroll } from '@uma/schema/factors';
import { compareReroll, type RerollResult } from '@uma/domain/factors';
import {
  Badge,
  Button,
  Collapsible,
  Dialog,
  EmptyState,
  Input,
  Notice,
  Skeleton,
  Table,
  toast,
  type Column,
} from '@uma/ui';
import { CriteriaDialog } from '../CriteriaDialog.tsx';
import { m } from '../messages.ts';
import { catalog, catalogFailed, deps, ensureCatalog } from '../state.ts';
import { prefsStore } from '../store.ts';
import { removeReroll, updateReroll } from './actions.ts';
import { addRound, nextRound } from './edit.ts';
import { FactorMatrix } from './FactorMatrix.tsx';
import { rm } from './messages.ts';
import { REROLL_PATH } from './paths.ts';
import { RoundDrawer } from './RoundDrawer.tsx';

const prefs = persisted(prefsStore);

/** 묶음 하나: 회차 비교표, 회차 넣기·고치기, 인자별 비교 */
export function RerollDetail({ reroll }: { reroll: FactorReroll }) {
  const [openRound, setOpenRound] = useState<number | null>(null);
  const [criteriaOpen, setCriteriaOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const cat = catalog.value;
  const { required } = prefs.value.value.criteria;
  const results = useMemo(
    () => (cat ? compareReroll(reroll.rounds, required, cat) : null),
    [reroll, required, cat],
  );
  const update = (change: (r: FactorReroll) => FactorReroll) =>
    updateReroll(deps(), reroll.id, change).then(
      () => true,
      () => {
        toast.error(rm.failed);
        return false;
      },
    );
  const next = nextRound(reroll);
  const add = async () => {
    if (await update((r) => addRound(r, next, new Date().toISOString()))) setOpenRound(next);
  };
  const remove = async () => {
    setConfirmRemove(false);
    try {
      await removeReroll(deps(), reroll.id);
      toast.success(rm.removed);
      navigate(REROLL_PATH);
    } catch {
      toast.error(rm.failed);
    }
  };
  const opened = reroll.rounds.find((r) => r.round === openRound);
  const addButton = (
    <Button
      variant="primary"
      icon="plus"
      disabled={reroll.rounds.length >= FACTOR_LIMITS.roundsPerReroll}
      onClick={add}
    >
      {rm.addRound(next)}
    </Button>
  );

  return (
    <div class="factors-page">
      <div class="factors-row factors-row--spread">
        <div class="factors-row factors-grow">
          <Button variant="ghost" icon="chevron-left" onClick={() => navigate(REROLL_PATH)}>
            {rm.backToList}
          </Button>
          <NameInput name={reroll.name} onSave={(name) => void update((r) => ({ ...r, name }))} />
        </div>
        {reroll.rounds.length > 0 && addButton}
      </div>
      {required.length ? (
        <div class="factors-row">
          <span class="uma-muted">{rm.required(required.length)}</span>
          <Button size="sm" variant="ghost" icon="sliders" onClick={() => setCriteriaOpen(true)}>
            {rm.criteria}
          </Button>
        </div>
      ) : (
        <Notice tone="neutral">
          <div class="factors-row">
            <span>{rm.noRequired}</span>
            <Button size="sm" onClick={() => setCriteriaOpen(true)}>
              {rm.criteria}
            </Button>
          </div>
        </Notice>
      )}
      {results ? (
        <Table
          columns={roundColumns(reroll, required.length)}
          rows={results}
          rowKey={(r) => String(r.round)}
          caption={rm.title}
          onRowClick={(r) => setOpenRound(r.round)}
          selectedKey={openRound === null ? null : String(openRound)}
          empty={<EmptyState icon="star" title={rm.noRounds} action={addButton} />}
        />
      ) : catalogFailed.value ? (
        <EmptyState
          icon="error"
          title={m.loadFailed}
          action={<Button onClick={() => void ensureCatalog()}>{m.retry}</Button>}
        />
      ) : (
        <Skeleton lines={4} />
      )}
      {cat && reroll.rounds.length > 1 && (
        <Collapsible title={rm.byFactor}>
          <FactorMatrix reroll={reroll} catalog={cat} />
        </Collapsible>
      )}
      <div>
        <Button variant="danger" size="sm" icon="trash" onClick={() => setConfirmRemove(true)}>
          {rm.remove}
        </Button>
      </div>

      {opened && cat && (
        <RoundDrawer
          key={opened.round}
          reroll={reroll}
          round={opened}
          catalog={cat}
          update={update}
          onClose={() => setOpenRound(null)}
        />
      )}
      <CriteriaDialog open={criteriaOpen} onClose={() => setCriteriaOpen(false)} />
      <Dialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        title={rm.remove}
        size="sm"
        footer={
          <>
            <Button onClick={() => setConfirmRemove(false)}>{rm.cancel}</Button>
            <Button variant="danger" onClick={remove}>
              {rm.remove}
            </Button>
          </>
        }
      >
        {rm.removeConfirm(reroll.name)}
        {reroll.individualId && <p class="uma-muted">{rm.removeKeepsIndividual}</p>}
      </Dialog>
    </div>
  );
}

/** 이름은 칸을 떠나거나 Enter를 누를 때 저장한다. 비우면 원래 이름으로 되돌린다 */
function NameInput({ name, onSave }: { name: string; onSave: (name: string) => void }) {
  const [text, setText] = useState(name);
  const commit = () => {
    const next = text.trim();
    if (!next) setText(name);
    else if (next !== name) onSave(next);
  };
  return (
    <Input
      aria-label={rm.name}
      class="factors-name"
      value={text}
      maxLength={FACTOR_LIMITS.name}
      onChange={setText}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && !e.isComposing && commit()}
    />
  );
}

function roundColumns(reroll: FactorReroll, goalCount: number): Column<RerollResult>[] {
  const countOf = (round: number) =>
    reroll.rounds.find((r) => r.round === round)?.factors.length ?? 0;
  return [
    {
      key: 'rank',
      header: rm.col.rank,
      width: '4.5rem',
      cell: (r) =>
        r.rank === null ? (
          <span class="uma-muted">—</span>
        ) : (
          <span class="uma-strong">{rm.rank(r.rank)}</span>
        ),
    },
    {
      key: 'round',
      header: rm.col.round,
      cell: (r) => (
        <span class="factors-row">
          <span class="uma-strong">{rm.round(r.round)}</span>
          {!r.complete && (
            <Badge tone="warn" icon="warning" title={rm.incompleteHelp}>
              {rm.incomplete}
            </Badge>
          )}
          {reroll.keptRound === r.round && (
            <Badge tone="accent" icon="check">
              {rm.kept}
            </Badge>
          )}
        </span>
      ),
    },
    ...(goalCount
      ? ([
          {
            key: 'goals',
            header: rm.col.goals,
            cell: (r) =>
              r.met === goalCount ? (
                <Badge tone="ok" icon="success">
                  {rm.allMet}
                </Badge>
              ) : (
                <span class="factors-nowrap">{rm.met(r.met, goalCount)}</span>
              ),
          },
          {
            key: 'lacking',
            header: rm.col.lacking,
            phone: { under: 'round' },
            cell: (r) => <LackingGoals result={r} />,
          },
        ] satisfies Column<RerollResult>[])
      : []),
    {
      key: 'count',
      header: rm.col.count,
      numeric: true,
      phone: 'hide',
      cell: (r) => (
        <span class="factors-nowrap">
          {rm.types(countOf(r.round))}
          {r.unreviewed > 0 && <span class="uma-muted"> ({rm.unreviewed(r.unreviewed)})</span>}
        </span>
      ),
    },
  ];
}

function LackingGoals({ result }: { result: RerollResult }) {
  const lacking = result.goals.filter((g) => g.status !== 'met');
  if (!lacking.length) return null;
  return (
    <span title={lacking.map((g) => `${g.name}: ${goalStatus(g.status)}`).join('\n')}>
      {lacking.map((g) => rm.lack(g.name, g.actual, g.stars)).join(', ')}
    </span>
  );
}
const goalStatus = (s: RerollResult['goals'][number]['status']) => (s === 'met' ? '' : rm.goal[s]);
