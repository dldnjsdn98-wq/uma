import { assetUrl } from '@uma/assets';
import { altScore, type Alternative } from '@uma/domain/lineage-search';
import type { LineageFailure } from '@uma/domain/lineage';
import { ASSET_BASE } from '@uma/runtime';
import { Badge, Button, Chip, HelpIcon, ImageCard, ProgressBar } from '@uma/ui';
import type { PlannerCtx } from './context.ts';
import { m } from './messages.ts';
import { reasonOf, slotEntry, type Objective } from './result-model.ts';
import { selectedAlt, showAlternative, type SearchView } from './search.ts';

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

/** 추천 3안(PLN-04 결과). 고른 안의 자세한 것은 ResultDetail */
export function Results({
  ctx,
  view: s,
  selected,
  objective,
}: {
  ctx: PlannerCtx;
  view: SearchView;
  selected: number;
  /** 안이 없으면 null */
  objective: Objective | null;
}) {
  const best = s.alternatives[0];
  const gain = s.scope?.initialScore != null && best ? altScore(best) - s.scope.initialScore : null;
  return (
    <section class="pln-section" aria-label={m.result.list}>
      <div class="pln-row uma-muted" aria-live="polite">
        <span>{statusText(s)}</span>
        {best && <span>{m.search.best(altScore(best), gain)}</span>}
        <HelpIcon>{m.search.scopeHelp}</HelpIcon>
      </div>
      {s.running && <ProgressBar label={m.search.running} />}
      {!s.alternatives.length && s.error && !s.running && (
        <SearchFailure error={s.error} diagnostics={s.diagnostics} />
      )}
      {best?.runnerUnowned && (
        <Badge tone="warn" icon="warning">
          {m.search.runnerUnowned}
        </Badge>
      )}
      {objective && s.alternatives.length > 0 && (
        <ul class="pln-lines">
          {s.alternatives.map((alt, k) => (
            <AlternativeRow
              key={alt.slots.join()}
              ctx={ctx}
              alt={alt}
              rank={k}
              selected={k === selected}
              reason={reasonOf(ctx, objective, alt)}
            />
          ))}
        </ul>
      )}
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
        {alt.slots.slice(1, 7).map((key, j) => {
          if (!key) return null;
          const entry = slotEntry(ctx, key);
          return (
            <ImageCard
              key={j}
              size={32}
              src={assetUrl('cards', entry.cardId, 32, ASSET_BASE)}
              alt={entry.card?.display.label ?? key}
              owned={entry.owned}
            />
          );
        })}
      </div>
      <strong class="pln-line__end">{m.result.points(altScore(alt))}</strong>
      <div class="pln-reason">
        <span class="uma-muted">{reason}</span>
        <Button
          size="sm"
          variant="secondary"
          aria-label={`${m.result.rank(rank)} ${m.actions.show}`}
          onClick={() => showAlternative(rank)}
        >
          {m.actions.show}
        </Button>
      </div>
    </li>
  );
}
