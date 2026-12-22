import { assetUrl } from '@uma/assets';
import { altScore, type Alternative } from '@uma/domain/lineage-search';
import type { LineageFailure } from '@uma/domain/lineage';
import { ASSET_BASE } from '@uma/runtime';
import { Badge, Button, Chip, HelpIcon, ImageCard, ProgressBar } from '@uma/ui';
import type { PlannerCtx } from './context.ts';
import { m, n0 } from './messages.ts';
import { objectiveOf, reasonOf, slotEntry } from './result-model.ts';
import { ResultDetail } from './ResultDetail.tsx';
import { search, selectedAlt, showAlternative, type SearchView } from './search.ts';

function statusText(s: SearchView): string {
  if (s.end === 'changed') return m.search.changed;
  if (s.running)
    return s.mode === 'fast'
      ? m.search.running
      : s.phase === 'initial'
        ? m.search.initial
        : m.search.refining;
  switch (s.end) {
    case 'fast':
      return m.search.fast;
    case 'completed':
      return s.alternatives.length ? m.search.completed : m.search.none;
    case 'time-limit':
      return m.search.timeLimit;
    case 'cancelled':
      return m.search.cancelled;
    default:
      return m.search.none;
  }
}

/** 추천 가계도 목록(PLN-04 결과 + 리빌드: 근거·새로 육성할 개체 → 덱 설계) */
export function Results({ ctx }: { ctx: PlannerCtx }) {
  const s = search.value;
  if (!s) return null;
  const sel = Math.min(selectedAlt.value, Math.max(0, s.alternatives.length - 1));
  const best = s.alternatives[0];
  const gain = s.scope?.initialScore != null && best ? altScore(best) - s.scope.initialScore : null;
  const objective = objectiveOf(ctx);
  const selected = s.alternatives[sel];

  return (
    <section class="pln-section" aria-live="polite">
      <div class="pln-row">
        <strong>{statusText(s)}</strong>
        <span>{m.search.time(s.scope?.firstResultMs ?? null, s.elapsedMs)}</span>
        {best && <Badge tone="accent">{m.search.best(altScore(best), gain)}</Badge>}
        <HelpIcon>{m.search.scopeHelp}</HelpIcon>
      </div>
      {s.running && <ProgressBar label={m.search.running} />}
      {s.scope && <small>{m.search.stats(s.scope)}</small>}
      {!s.alternatives.length && s.error && !s.running && (
        <SearchFailure error={s.error} diagnostics={s.diagnostics} />
      )}
      {best?.runnerUnowned && (
        <Badge tone="warn" icon="warning">
          {m.search.runnerUnowned}
        </Badge>
      )}
      <ul class="pln-lines">
        {s.alternatives.map((alt, k) => (
          <AlternativeRow
            key={alt.slots.join()}
            ctx={ctx}
            alt={alt}
            rank={k}
            selected={k === sel}
            reason={reasonOf(ctx, objective, alt)}
          />
        ))}
      </ul>
      {selected && <ResultDetail ctx={ctx} alt={selected} objective={objective} />}
    </section>
  );
}

/** 실패 이유와 탈락 사유 집계 */
function SearchFailure({
  error,
  diagnostics,
}: {
  error: LineageFailure;
  diagnostics: SearchView['diagnostics'];
}) {
  return (
    <div class="pln-section">
      <span role="alert">{m.failure(error)}</span>
      {diagnostics.length > 0 && (
        <>
          <strong>{m.search.diagnostics}</strong>
          <ul class="pln-lines">
            {diagnostics.map((d, k) => (
              <li key={k} class="pln-line">
                {m.failure(d.failure)} <Badge tone="neutral">{d.count}</Badge>
              </li>
            ))}
          </ul>
          <small>{m.search.notProof}</small>
        </>
      )}
    </div>
  );
}

/** 안 하나: 6칸 초상화, 점수, 근거 한 줄 */
function AlternativeRow({
  ctx,
  alt,
  rank,
  selected,
  reason,
}: {
  ctx: PlannerCtx;
  alt: Alternative;
  rank: number;
  selected: boolean;
  reason: string;
}) {
  return (
    <li class="pln-line">
      <Chip selected={selected} onClick={() => (selectedAlt.value = rank)}>
        {m.result.rank(rank)}
      </Chip>
      <div class="pln-row">
        {alt.slots
          .slice(1, 7)
          .map((key, j) =>
            key ? (
              <ImageCard
                key={j}
                size={32}
                src={assetUrl('cards', slotEntry(ctx, key).cardId, 32, ASSET_BASE)}
                alt={slotEntry(ctx, key).card?.display.label ?? key}
                owned={slotEntry(ctx, key).owned}
              />
            ) : null,
          )}
      </div>
      <div class="pln-line__end">
        <Badge tone="accent">
          {m.result.total} {n0(altScore(alt))}
        </Badge>
        {alt.objective && (
          <Badge tone="neutral">
            {m.result.skill} {Math.round(Math.min(100, alt.objective.parts.skill))}%
          </Badge>
        )}
        <Badge tone="neutral">
          {m.result.affinity} {alt.score.base}
        </Badge>
        {alt.objective && (
          <Badge tone="neutral">
            {m.result.newTrainings} {alt.objective.parts.newTrainings}
          </Badge>
        )}
        <Button size="sm" variant="secondary" onClick={() => showAlternative(rank)}>
          {m.actions.show}
        </Button>
      </div>
      <small class="pln-reason">{reason}</small>
    </li>
  );
}
