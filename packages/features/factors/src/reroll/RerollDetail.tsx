import { useMemo, useState } from 'preact/hooks';
import { navigate, persisted } from '@uma/runtime';
import { FACTOR_LIMITS, type FactorReroll } from '@uma/schema/factors';
import { compareReroll, type FactorCatalog, type RerollResult } from '@uma/domain/factors';
import {
  ActionRow,
  Badge,
  Button,
  Collapsible,
  Dialog,
  EmptyState,
  Input,
  LinkList,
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
import { PickPanel } from './PickPanel.tsx';
import { ColorCell, EffectiveCell } from './RoundCells.tsx';
import { RoundDrawer } from './RoundDrawer.tsx';
import { useComparison, type Comparison } from './use-comparison.ts';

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
  const comparison = useComparison(reroll, required, cat);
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
  const full = reroll.rounds.length >= FACTOR_LIMITS.roundsPerReroll;
  const addButton = (
    <Button variant="primary" icon="plus" disabled={full} onClick={add}>
      {rm.addRound(next)}
    </Button>
  );

  return (
    <div class="factors-page">
      {/* 추천이 있으면 그 문장이 제목이다 */}
      {!comparison.pick && <h1 class="uma-visually-hidden">{rm.title}</h1>}
      <div class="factors-row factors-row--spread">
        <div class="factors-row factors-grow">
          <Button variant="ghost" icon="chevron-left" onClick={() => navigate(REROLL_PATH)}>
            {rm.backToList}
          </Button>
          <NameInput name={reroll.name} onSave={(name) => void update((r) => ({ ...r, name }))} />
        </div>
        {!comparison.pick && reroll.rounds.length > 0 && addButton}
      </div>
      {comparison.pick && (
        <PickPanel
          pick={comparison.pick}
          onOpenRound={setOpenRound}
          addRound={{ label: rm.addRound(next), run: () => void add(), disabled: full }}
        />
      )}
      {results && cat ? (
        <div class="factors-rounds">
          <Table
            columns={roundColumns(reroll, required.length, comparison, cat)}
            rows={results}
            rowKey={(r) => String(r.round)}
            caption={rm.title}
            onRowClick={(r) => setOpenRound(r.round)}
            selectedKey={openRound === null ? null : String(openRound)}
            empty={<EmptyState icon="star" title={rm.noRounds} action={addButton} />}
          />
        </div>
      ) : catalogFailed.value ? (
        <EmptyState
          icon="error"
          title={m.loadFailed}
          action={<Button onClick={() => void ensureCatalog()}>{m.retry}</Button>}
        />
      ) : (
        <Skeleton lines={4} />
      )}
      <div>
        {cat && reroll.rounds.length > 1 && (
          <Collapsible look="row" plain title={rm.byFactor}>
            <FactorMatrix reroll={reroll} catalog={cat} />
          </Collapsible>
        )}
        <LinkList label={rm.settings} plain>
          <ActionRow
            onClick={() => setCriteriaOpen(true)}
            description={rm.criteriaNote}
            meta={required.length ? rm.types(required.length) : rm.noRequired}
          >
            {rm.criteria}
          </ActionRow>
        </LinkList>
      </div>
      <div>
        <Button variant="ghost" size="sm" icon="trash" onClick={() => setConfirmRemove(true)}>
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
            <Button onClick={() => setConfirmRemove(false)}>{m.close}</Button>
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

function roundColumns(
  reroll: FactorReroll,
  goalCount: number,
  { pick, views, judged }: Comparison,
  catalog: FactorCatalog,
): Column<RerollResult>[] {
  const picked = pick?.kind === 'pick' ? pick.round : null;
  const under = { phone: { under: 'round' } } as const;
  return [
    // 순위는 조건 인자를 정했을 때만 있다
    ...(goalCount
      ? ([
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
        ] satisfies Column<RerollResult>[])
      : []),
    {
      key: 'round',
      header: rm.col.round,
      cell: (r) => (
        <span class="factors-row">
          <span class="uma-strong">{rm.round(r.round)}</span>
          {picked === r.round && (
            <Badge tone="accent" icon="star">
              {rm.recommended}
            </Badge>
          )}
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
            ...under,
            cell: (r) => <LackingGoals result={r} />,
          },
        ] satisfies Column<RerollResult>[])
      : []),
    {
      key: 'colors',
      header: rm.col.colors,
      ...under,
      cell: (r) => <ColorCell view={views.get(r.round)!} />,
    },
    ...(judged
      ? ([
          {
            key: 'effective',
            header: rm.col.effective,
            ...under,
            cell: (r) => (
              <EffectiveCell
                view={views.get(r.round)!}
                picked={picked === null || picked === r.round ? undefined : views.get(picked)}
                catalog={catalog}
              />
            ),
          },
        ] satisfies Column<RerollResult>[])
      : []),
    {
      key: 'count',
      header: rm.col.count,
      numeric: true,
      phone: { under: 'round', label: true },
      cell: (r) => <span class="factors-nowrap">{rm.types(views.get(r.round)!.total)}</span>,
    },
  ];
}

function LackingGoals({ result }: { result: RerollResult }) {
  const lacking = result.goals.filter((g) => g.status !== 'met');
  if (!lacking.length) return null;
  return <span>{lacking.map((g) => rm.lack(g.name, g.actual, g.stars)).join(', ')}</span>;
}
