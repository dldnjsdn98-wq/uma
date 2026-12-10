import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { recommendSlot, type SlotCandidate } from '@uma/domain/lineage';
import type { PreciseOutcome } from '@uma/domain/lineage-search';
import { ASSET_BASE } from '@uma/runtime';
import { plannerBatch, type PlannerRequest } from '@uma/workers/planner';
import {
  Badge,
  Button,
  Collapsible,
  Dialog,
  ImageCard,
  ProgressBar,
  SearchInput,
  Segmented,
  Select,
} from '@uma/ui';
import { applyPlan, setDraft } from './actions.ts';
import type { PlannerCtx } from './context.ts';
import { m } from './messages.ts';
import { lineageCard } from './search.ts';

interface Props {
  ctx: PlannerCtx;
  index: number | null;
  request: PlannerRequest | null;
  onClose: () => void;
}

type Mode = 'keep' | 'rebuild';
const LIMIT = 60;

/** 한 칸 추천(PLN-11): 다른 칸 유지(상성 순) / 이 후보로 재설계(Worker, 후보당 약 1.5초) */
export function RecommendDialog({ ctx, index, request, onClose }: Props) {
  const [mode, setMode] = useState<Mode>('keep');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [budget, setBudget] = useState('60000');
  const [batch, setBatch] = useState<{
    running: boolean;
    done: number;
    total: number;
    results: Map<string, PreciseOutcome>;
  }>({
    running: false,
    done: 0,
    total: 0,
    results: new Map(),
  });
  const abort = useRef<AbortController | null>(null);
  const open = index !== null;
  const i = index ?? 0;

  const rows = useMemo(
    () =>
      open
        ? recommendSlot(ctx.draft, i, ctx.cards, { ...ctx.evalCtx, affinity: ctx.affinity })
        : [],
    [open, i, ctx.draft, ctx.cards, ctx.evalCtx, ctx.affinity],
  );
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    // 입력이 바뀌거나 닫으면 계산을 멈춘다
    abort.current?.abort();
    setBatch({ running: false, done: 0, total: 0, results: new Map() });
    setPicked(null);
  }, [open, i, ctx.draft]);

  const q = query.trim().toLowerCase();
  const visible = (r: SlotCandidate) =>
    !q || (ctx.card(r.cardId)?.display.label.toLowerCase().includes(q) ?? false);
  const valid = rows.filter((r) => r.valid && visible(r)).slice(0, LIMIT);
  const invalid = rows.filter((r) => !r.valid && visible(r)).slice(0, LIMIT);

  const runBatch = async () => {
    if (!request) return;
    const ac = new AbortController();
    abort.current = ac;
    const ids = rows.filter((r) => !batch.results.has(r.cardId)).map((r) => r.cardId);
    const results = new Map(batch.results);
    setBatch({ running: true, done: 0, total: ids.length, results });
    const { runnerId: _r, draft: _d, ...rest } = request;
    try {
      await plannerBatch(
        () => ({
          cards: ctx.data.catalog.cards.map(lineageCard),
          affinity: { items: ctx.data.affinityFile.items },
        }),
        {
          dataVersion: ctx.data.version,
          request: rest,
          draft: ctx.draft,
          index: i,
          cardIds: ids,
          editBase: ctx.state.base,
          budgetMs: Number(budget) || Infinity,
          candidateBudgetMs: 1500,
        },
        {
          signal: ac.signal,
          onProgress: (e) => {
            if (!('kind' in e) || e.kind !== 'result' || !e.outcome) return;
            const prev = results.get(e.cardId);
            const score = (o: PreciseOutcome) =>
              o.alternatives[0]?.objective?.total ?? o.alternatives[0]?.score.base ?? -Infinity;
            if (!prev || score(e.outcome) >= score(prev)) results.set(e.cardId, e.outcome);
            setBatch({ running: true, done: e.checked, total: e.total, results: new Map(results) });
          },
        },
      );
    } catch {
      /* 중단 */
    }
    setBatch((b) => ({ ...b, running: false }));
  };

  const ranked = [...batch.results.entries()]
    .filter(([, o]) => o.alternatives.length)
    .sort(
      (a, b) =>
        (b[1].alternatives[0]!.objective?.total ?? b[1].alternatives[0]!.score.base) -
        (a[1].alternatives[0]!.objective?.total ?? a[1].alternatives[0]!.score.base),
    );

  const apply = () => {
    if (!picked) return;
    if (mode === 'keep')
      void setDraft(
        ctx.draft.map((n) =>
          n.index === i
            ? {
                ...n,
                cardId: picked,
                individualId: undefined,
                instanceId: `individual-${i}-${Date.now().toString(36)}`,
              }
            : n,
        ),
      );
    else {
      const plan = batch.results.get(picked)?.alternatives[0]?.plan;
      if (plan) void applyPlan(plan, ctx.inputs.output);
    }
    onClose();
  };

  const row = (r: SlotCandidate) => {
    const card = ctx.card(r.cardId);
    return (
      <li key={r.cardId} class="pln-line">
        <label class="pln-row">
          <input
            type="radio"
            name="pln-rec"
            checked={picked === r.cardId}
            onChange={() => setPicked(r.cardId)}
          />
          <ImageCard
            size={32}
            src={assetUrl('cards', r.cardId, 32, ASSET_BASE)}
            alt={card?.display.label ?? r.cardId}
            owned={r.owned}
          />
          <span>{card?.display.label}</span>
        </label>
        <div class="pln-line__end">
          <Badge tone={r.owned ? 'neutral' : 'warn'}>{r.owned ? m.owned : m.unowned}</Badge>
          {r.correctionImpossible && <Badge tone="danger">{m.recommend.impossible}</Badge>}
          {r.local && (
            <Badge tone="neutral">
              {m.recommend.local(r.local.root)} {r.local.score.base}
            </Badge>
          )}
          <strong>{r.score.base}</strong>
          <small>{m.recommend.delta(r.delta)}</small>
          {!r.valid && <small>{r.reasons.map(m.reason).join(', ')}</small>}
        </div>
      </li>
    );
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={m.recommend.title(i)}
      footer={
        <Button
          variant="primary"
          disabled={
            !picked || (mode === 'rebuild' && !batch.results.get(picked!)?.alternatives.length)
          }
          onClick={apply}
        >
          {m.actions.apply}
        </Button>
      }
    >
      <div class="pln-stack">
        <div class="pln-row">
          <Segmented
            label={m.recommend.title(i)}
            value={mode}
            onChange={(v) => (setMode(v), setPicked(null))}
            items={[
              { value: 'keep', label: m.recommend.keep },
              { value: 'rebuild', label: m.recommend.rebuild },
            ]}
          />
          <SearchInput value={query} onChange={setQuery} label={m.actions.pick} />
        </div>
        {mode === 'keep' ? (
          <>
            <strong>{m.recommend.valid(rows.filter((r) => r.valid).length)}</strong>
            <ul class="pln-lines pln-list">{valid.map(row)}</ul>
            <Collapsible title={m.recommend.invalid(rows.filter((r) => !r.valid).length)}>
              <ul class="pln-lines pln-list">{invalid.map(row)}</ul>
            </Collapsible>
          </>
        ) : (
          <>
            <div class="pln-row">
              <Select
                label={m.recommend.budget}
                value={budget}
                onChange={setBudget}
                options={[60000, 180000, 600000, 0].map((v) => ({
                  value: String(v),
                  label: m.recommend.budgets[v]!,
                }))}
              />
              {batch.running ? (
                <Button onClick={() => abort.current?.abort()}>{m.recommend.stop}</Button>
              ) : (
                <Button variant="primary" disabled={!request} onClick={() => void runBatch()}>
                  {m.recommend.run}
                </Button>
              )}
              {batch.total > 0 && <span>{m.recommend.progress(batch.done, batch.total)}</span>}
            </div>
            {batch.running && (
              <ProgressBar
                value={batch.done}
                max={Math.max(1, batch.total)}
                label={m.recommend.run}
              />
            )}
            <ul class="pln-lines pln-list">
              {ranked
                .filter(([id]) => visible({ cardId: id } as SlotCandidate))
                .slice(0, LIMIT)
                .map(([id, o]) => {
                  const a = o.alternatives[0]!;
                  const card = ctx.card(id);
                  return (
                    <li key={id} class="pln-line">
                      <label class="pln-row">
                        <input
                          type="radio"
                          name="pln-rec2"
                          checked={picked === id}
                          onChange={() => setPicked(id)}
                        />
                        <ImageCard
                          size={32}
                          src={assetUrl('cards', id, 32, ASSET_BASE)}
                          alt={card?.display.label ?? id}
                          owned={ctx.isOwned(id)}
                        />
                        <span>{card?.display.label}</span>
                      </label>
                      <div class="pln-line__end">
                        {a.objective && (
                          <Badge tone="accent">
                            {m.result.total} {Math.round(a.objective.total)}
                          </Badge>
                        )}
                        <strong>{a.score.base}</strong>
                      </div>
                    </li>
                  );
                })}
            </ul>
          </>
        )}
      </div>
    </Dialog>
  );
}
