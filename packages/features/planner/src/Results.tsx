import { assetUrl } from '@uma/assets';
import { individualIdOf, type TopEntry } from '@uma/domain/lineage';
import {
  altScore,
  buildObjective,
  newTrainingSlots,
  objectivePool,
  type Alternative,
} from '@uma/domain/lineage-search';
import { ASSET_BASE } from '@uma/runtime';
import { Badge, Button, Chip, HelpIcon, ImageCard, ProgressBar, Stat, StatRow } from '@uma/ui';
import { canDesignDeck, sendToDeck } from './actions.ts';
import type { PlannerCtx } from './context.ts';
import { m, n0 } from './messages.ts';
import { weightsOf } from './model.ts';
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

/** 결과 칸 키 → 카드·실제 개체 */
function slotEntry(ctx: PlannerCtx, key: string) {
  const id = individualIdOf(key);
  const individual = id ? ctx.individual(id) : undefined;
  const cardId = individual?.cardId ?? key;
  return { cardId, card: ctx.card(cardId), individual, owned: !!id || ctx.isOwned(cardId) };
}

/** 결과 안의 칸 키 → 후보(목표 점수 재계산·새 육성 목록용) */
function topOf(ctx: PlannerCtx, a: Alternative): (TopEntry | null)[] {
  return a.slots.map((k) => {
    if (!k) return null;
    const { card, individual } = slotEntry(ctx, k);
    return card ? { card, key: k, ...(individual ? { individual } : {}) } : null;
  });
}

/** 추천 가계도 목록(PLN-04 결과 + 리빌드: 근거·새로 육성할 개체 → 덱 설계) */
export function Results({ ctx }: { ctx: PlannerCtx }) {
  const s = search.value;
  if (!s) return null;
  const sel = Math.min(selectedAlt.value, Math.max(0, s.alternatives.length - 1));
  const best = s.alternatives[0];
  const score = altScore;
  const gain = s.scope?.initialScore != null && best ? score(best) - s.scope.initialScore : null;
  const runner = ctx.inputs.runner ?? ctx.cards[0]!;
  const objective = buildObjective({
    weights: weightsOf(ctx.state.settings),
    runner,
    race: ctx.inputs.race,
    output: ctx.inputs.output,
    targets: ctx.inputs.targets,
    isOwned: ctx.isOwned,
    affinity: ctx.affinity,
    pool: objectivePool(
      ctx.cards,
      ctx.state.settings.useIndividuals ? ctx.individuals : [],
      runner,
      ctx.card,
    ),
  });
  const a = s.alternatives[sel];
  const top = a ? topOf(ctx, a) : [];
  const coverage = a ? objective.coverage(top) : [];
  const fresh = a ? newTrainingSlots(a.plan, top) : [];
  const whiteTargets = ctx.inputs.targets.filter((t) => !t.cards).map((t) => t.id);
  /** 안마다 근거 한 줄(#07): 기대 가치가 큰 목표 스킬 2개와 새로 육성할 수 */
  const reasonOf = (alt: Alternative) => {
    const t = topOf(ctx, alt);
    const skills = alt.objective
      ? objective
          .coverage(t)
          .filter((c) => c.chance > 0)
          .sort((x, y) => y.value * y.chance - x.value * x.chance)
          .slice(0, 2)
          .map((c) => c.name)
      : [];
    return m.result.reason(skills, newTrainingSlots(alt.plan, t).length, alt.score.base);
  };

  return (
    <section class="pln-section" aria-live="polite">
      <div class="pln-row">
        <strong>{statusText(s)}</strong>
        <span>{m.search.time(s.scope?.firstResultMs ?? null, s.elapsedMs)}</span>
        {best && <Badge tone="accent">{m.search.best(score(best), gain)}</Badge>}
        <HelpIcon>{m.search.scopeHelp}</HelpIcon>
      </div>
      {s.running && <ProgressBar label={m.search.running} />}
      {s.scope && <small>{m.search.stats(s.scope)}</small>}
      {!s.alternatives.length && s.error && !s.running && (
        <div class="pln-section">
          <span role="alert">{m.failure(s.error)}</span>
          {s.diagnostics.length > 0 && (
            <>
              <strong>{m.search.diagnostics}</strong>
              <ul class="pln-lines">
                {s.diagnostics.map((d, k) => (
                  <li key={k} class="pln-line">
                    {m.failure(d.failure)} <Badge tone="neutral">{d.count}</Badge>
                  </li>
                ))}
              </ul>
              <small>{m.search.notProof}</small>
            </>
          )}
        </div>
      )}
      {best?.runnerUnowned && (
        <Badge tone="warn" icon="warning">
          {m.search.runnerUnowned}
        </Badge>
      )}
      <ul class="pln-lines">
        {s.alternatives.map((alt, k) => (
          <li key={alt.slots.join()} class="pln-line">
            <Chip selected={k === sel} onClick={() => (selectedAlt.value = k)}>
              {m.result.rank(k)}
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
                {m.result.total} {n0(score(alt))}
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
              <Button size="sm" variant="secondary" onClick={() => showAlternative(k)}>
                {m.actions.show}
              </Button>
            </div>
            <small class="pln-reason">{reasonOf(alt)}</small>
          </li>
        ))}
      </ul>
      {a && (
        <div class="pln-section">
          <h3 class="pln-h">{m.result.why}</h3>
          <StatRow>
            <Stat label={m.result.affinity} value={a.score.base} help={m.result.affinityOnly} />
            {a.objective && (
              <Stat
                label={m.result.skill}
                value={Math.round(Math.min(100, a.objective.parts.skill))}
                unit="%"
                hint={m.result.skillRaw(a.objective.parts.skillRaw)}
                help={m.result.skillHelp}
              />
            )}
            {a.objective && (
              <Stat label={m.result.red} value={Math.round(a.objective.parts.red)} unit="%" />
            )}
            <Stat label={m.result.newTrainings} value={fresh.length} accent />
          </StatRow>
          {coverage.length > 0 && (
            <div class="pln-row">
              <strong>{m.result.skills}</strong>
              {coverage.map((c) => (
                <Chip
                  key={c.id}
                  factor={c.slots.length ? 'green' : 'white'}
                  title={c.slots.map((x) => `#${x}`).join(', ')}
                >
                  {c.name} {Math.round(c.chance * 100)}%
                </Chip>
              ))}
            </div>
          )}
          {objective.scale.undeliverable.length > 0 && (
            <div class="pln-row">
              <strong>{m.result.deckSkills}</strong>
              <HelpIcon>{m.result.deckSkillsHelp}</HelpIcon>
              {objective.scale.undeliverable.map((t) => (
                <Chip key={t.id} factor="white">
                  {t.name}
                </Chip>
              ))}
            </div>
          )}
          {a.rentalStages.length > 0 && (
            <div class="pln-row">
              <strong>{m.result.rentals}</strong>
              {a.rentalStages.map((r) => (
                <Badge key={r.position} tone="neutral">
                  #{r.position}{' '}
                  {
                    ctx.card(a.plan.nodes.find((n) => n.index === r.position)?.cardId ?? '')
                      ?.display.name
                  }
                </Badge>
              ))}
            </div>
          )}
          <strong>{m.result.newList}</strong>
          {fresh.length === 0 ? (
            <span>{m.result.none}</span>
          ) : (
            <ul class="pln-lines">
              {fresh.map((i) => {
                const e = top[i]!;
                return (
                  <li key={i} class="pln-line">
                    <ImageCard
                      size={32}
                      src={assetUrl('cards', e.card.id, 32, ASSET_BASE)}
                      alt={ctx.card(e.card.id)?.display.label ?? e.card.id}
                    />
                    <span>
                      #{i} {ctx.card(e.card.id)?.display.label}
                    </span>
                    {canDesignDeck() && (
                      <div class="pln-line__end">
                        <Button size="sm" onClick={() => void sendToDeck(e.card.id, whiteTargets)}>
                          {m.actions.deck}
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {a.slots.some((k) => individualIdOf(k)) && (
            <div class="pln-row">
              <strong>{m.result.individual}</strong>
              {a.slots
                .filter((k) => individualIdOf(k))
                .map((k) => (
                  <Badge key={k} tone="accent">
                    #{a.slots.indexOf(k)} {slotEntry(ctx, k).individual?.name}
                  </Badge>
                ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
