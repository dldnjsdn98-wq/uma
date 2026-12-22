import { useEffect, useMemo, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { recommendSlot, type SlotCandidate } from '@uma/domain/lineage';
import { matchText } from '@uma/core';
import { ASSET_BASE } from '@uma/runtime';
import type { PlannerRequest } from '@uma/workers/planner';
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
import { useRebuild, type Rebuild } from './use-rebuild.ts';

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
  const open = index !== null;
  const i = index ?? 0;

  const rows = useMemo(
    () =>
      open
        ? recommendSlot(ctx.editDraft, i, ctx.cards, { ...ctx.evalCtx, affinity: ctx.affinity })
        : [],
    [open, i, ctx.editDraft, ctx.cards, ctx.evalCtx, ctx.affinity],
  );
  const rebuild = useRebuild(ctx, request, index);
  // 칸이나 초안이 바뀌거나 닫으면 고른 후보를 지운다
  useEffect(() => setPicked(null), [index, ctx.editDraft]);

  const visibleId = (id: string) => {
    const c = ctx.card(id);
    return !query.trim() || (!!c && matchText(query, [c.display.label, c.nameJa, c.id]));
  };
  const visible = (r: SlotCandidate) => visibleId(r.cardId);
  const valid = rows.filter((r) => r.valid && visible(r)).slice(0, LIMIT);
  const invalid = rows.filter((r) => !r.valid && visible(r)).slice(0, LIMIT);

  const apply = () => {
    if (!picked) return;
    if (mode === 'keep')
      void setDraft(
        ctx.editDraft.map((n) =>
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
      const plan = rebuild.results.get(picked)?.alternatives[0]?.plan;
      if (plan) void applyPlan(plan, ctx.inputs.output);
    }
    onClose();
  };

  const row = (r: SlotCandidate) => (
    <CandidateRow
      key={r.cardId}
      ctx={ctx}
      candidate={r}
      checked={picked === r.cardId}
      onPick={() => setPicked(r.cardId)}
    />
  );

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
            !picked || (mode === 'rebuild' && !rebuild.results.get(picked)?.alternatives.length)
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
          <RebuildPanel
            ctx={ctx}
            rebuild={rebuild}
            budget={budget}
            onBudget={setBudget}
            canRun={!!request}
            onRun={() =>
              void rebuild.run(
                rows.map((r) => r.cardId),
                Number(budget) || Infinity,
              )
            }
            visible={visibleId}
            picked={picked}
            onPick={setPicked}
          />
        )}
      </div>
    </Dialog>
  );
}

/** 후보 고르기(라디오 + 초상화 + 이름) */
function CandidatePick({
  ctx,
  cardId,
  group,
  checked,
  onPick,
}: {
  ctx: PlannerCtx;
  cardId: string;
  group: string;
  checked: boolean;
  onPick: () => void;
}) {
  const card = ctx.card(cardId);
  return (
    <label class="pln-row">
      <input type="radio" name={group} checked={checked} onChange={onPick} />
      <ImageCard
        size={32}
        src={assetUrl('cards', cardId, 32, ASSET_BASE)}
        alt={card?.display.label ?? cardId}
        owned={ctx.isOwned(cardId)}
      />
      <span>{card?.display.label}</span>
    </label>
  );
}

/** 다른 칸을 유지할 때의 후보 한 줄: 보유, 보정, 상성 변화, 위반 이유 */
function CandidateRow({
  ctx,
  candidate: r,
  checked,
  onPick,
}: {
  ctx: PlannerCtx;
  candidate: SlotCandidate;
  checked: boolean;
  onPick: () => void;
}) {
  return (
    <li class="pln-line">
      <CandidatePick
        ctx={ctx}
        cardId={r.cardId}
        group="pln-rec"
        checked={checked}
        onPick={onPick}
      />
      <div class="pln-line__end">
        <Badge tone={r.owned ? 'neutral' : 'warn'} icon={r.owned ? 'check' : 'warning'}>
          {r.owned ? m.owned : m.unowned}
        </Badge>
        {r.correctionImpossible && (
          <Badge tone="danger" icon="error">
            {m.recommend.impossible}
          </Badge>
        )}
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
}

/** 이 후보로 재설계: 계산 시간·실행·진행률과 성립한 후보 순위 */
function RebuildPanel({
  ctx,
  rebuild,
  budget,
  onBudget,
  canRun,
  onRun,
  visible,
  picked,
  onPick,
}: {
  ctx: PlannerCtx;
  rebuild: Rebuild;
  budget: string;
  onBudget: (budget: string) => void;
  canRun: boolean;
  onRun: () => void;
  visible: (cardId: string) => boolean;
  picked: string | null;
  onPick: (cardId: string) => void;
}) {
  return (
    <>
      <div class="pln-row">
        <Select
          label={m.recommend.budget}
          value={budget}
          onChange={onBudget}
          options={[60000, 180000, 600000, 0].map((v) => ({
            value: String(v),
            label: m.recommend.budgets[v]!,
          }))}
        />
        {rebuild.running ? (
          <Button onClick={rebuild.stop}>{m.recommend.stop}</Button>
        ) : (
          <Button variant="primary" disabled={!canRun} onClick={onRun}>
            {m.recommend.run}
          </Button>
        )}
        {rebuild.total > 0 && <span>{m.recommend.progress(rebuild.done, rebuild.total)}</span>}
      </div>
      {rebuild.running && (
        <ProgressBar
          value={rebuild.done}
          max={Math.max(1, rebuild.total)}
          label={m.recommend.run}
        />
      )}
      <ul class="pln-lines pln-list">
        {rebuild.ranked
          .filter(([id]) => visible(id))
          .slice(0, LIMIT)
          .map(([id, o]) => {
            const a = o.alternatives[0]!;
            return (
              <li key={id} class="pln-line">
                <CandidatePick
                  ctx={ctx}
                  cardId={id}
                  group="pln-rec2"
                  checked={picked === id}
                  onPick={() => onPick(id)}
                />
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
  );
}
