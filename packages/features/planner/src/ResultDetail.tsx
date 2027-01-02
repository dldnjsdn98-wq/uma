import { assetUrl } from '@uma/assets';
import { individualIdOf } from '@uma/domain/lineage';
import type { Alternative } from '@uma/domain/lineage-search';
import { ASSET_BASE } from '@uma/runtime';
import { Badge, Button, Chip, Collapsible, ImageCard, Stat, StatRow } from '@uma/ui';
import { canDesignDeck } from './actions.ts';
import type { PlannerCtx } from './context.ts';
import { m } from './messages.ts';
import { designDeckAt, slotEntry, type Objective, type PlanView } from './result-model.ts';
import type { SearchView } from './search.ts';

/** 고른 안의 자세한 것: 새로 육성할 개체는 펼쳐 두고, 근거·스킬·대여·실제 개체는 행을 누르면 펼친다 */
export function ResultDetail({
  ctx,
  alt,
  view,
  objective,
  search,
}: {
  ctx: PlannerCtx;
  alt: Alternative;
  view: PlanView;
  objective: Objective;
  search: Pick<SearchView, 'scope' | 'elapsedMs'>;
}) {
  const { coverage, covered, fresh } = view;
  const { undeliverable } = objective.scale;
  const individuals = alt.slots.filter((k) => individualIdOf(k));
  return (
    <>
      <section aria-labelledby="pln-fresh">
        <h2 id="pln-fresh" class="uma-section-title">
          {m.result.newList}
        </h2>
        <NewTrainings ctx={ctx} view={view} />
      </section>
      <div>
        <Collapsible
          look="row"
          plain
          title={m.result.why}
          value={`${m.result.affinity} ${m.result.points(alt.score.base)}`}
        >
          <div class="pln-section">
            <StatRow>
              <Stat label={m.result.affinity} value={alt.score.base} help={m.result.affinityOnly} />
              {alt.objective && (
                <Stat
                  label={m.result.skill}
                  value={Math.round(Math.min(100, alt.objective.parts.skill))}
                  unit="%"
                  hint={m.result.skillRaw(alt.objective.parts.skillRaw)}
                  help={m.result.skillHelp}
                />
              )}
              {alt.objective && (
                <Stat label={m.result.red} value={Math.round(alt.objective.parts.red)} unit="%" />
              )}
              <Stat label={m.result.newTrainings} value={fresh.length} accent />
            </StatRow>
            <span class="uma-muted">
              {m.search.time(search.scope?.firstResultMs ?? null, search.elapsedMs)}
            </span>
            {search.scope && <span class="uma-muted">{m.search.stats(search.scope)}</span>}
          </div>
        </Collapsible>
        {coverage.length > 0 && (
          <Collapsible
            look="row"
            plain
            title={m.result.skills}
            value={m.result.covered(covered, coverage.length)}
          >
            <div class="pln-row pln-chips">
              {coverage.map((c) => (
                <Chip key={c.id} factor={c.slots.length ? 'green' : 'white'}>
                  {m.result.coverage(c.name, c.chance, c.slots)}
                </Chip>
              ))}
            </div>
          </Collapsible>
        )}
        {undeliverable.length > 0 && (
          <Collapsible
            look="row"
            plain
            title={m.result.deckSkills}
            value={m.count(undeliverable.length)}
          >
            <div class="pln-section">
              <span class="uma-muted">{m.result.deckSkillsHelp}</span>
              <div class="pln-row pln-chips">
                {undeliverable.map((t) => (
                  <Chip key={t.id} factor="white">
                    {t.name}
                  </Chip>
                ))}
              </div>
            </div>
          </Collapsible>
        )}
        {alt.rentalStages.length > 0 && (
          <Collapsible
            look="row"
            plain
            title={m.result.rentals}
            value={m.people(alt.rentalStages.length)}
          >
            <div class="pln-row">
              {alt.rentalStages.map((r) => (
                <Badge key={r.position} tone="neutral">
                  #{r.position}{' '}
                  {
                    ctx.card(alt.plan.nodes.find((n) => n.index === r.position)?.cardId ?? '')
                      ?.display.name
                  }
                </Badge>
              ))}
            </div>
          </Collapsible>
        )}
        {individuals.length > 0 && (
          <Collapsible
            look="row"
            plain
            title={m.result.individual}
            value={m.people(individuals.length)}
          >
            <div class="pln-row">
              {individuals.map((k) => {
                const name = slotEntry(ctx, k).individual?.name ?? '';
                return (
                  <Badge key={k} tone="accent">
                    #{alt.slots.indexOf(k)}{' '}
                    {ctx.isInheritOnly(individualIdOf(k)!) ? m.node.individualMarked(name) : name}
                  </Badge>
                );
              })}
            </div>
          </Collapsible>
        )}
      </div>
    </>
  );
}

/** 새로 육성할 개체와 그 개체의 인자작 덱 설계 */
function NewTrainings({ ctx, view }: { ctx: PlannerCtx; view: PlanView }) {
  if (!view.fresh.length) return <span class="uma-muted">{m.result.noTrainings}</span>;
  return (
    <ul class="pln-lines">
      {view.fresh.map(({ slot, cardId }) => {
        const display = ctx.card(cardId)?.display;
        return (
          <li key={slot} class="pln-fresh">
            <ImageCard size={32} src={assetUrl('cards', cardId, 32, ASSET_BASE)} alt="" />
            <span class="pln-fresh__name">
              #{slot} {display?.label ?? cardId}
            </span>
            {canDesignDeck() && (
              <Button
                size="sm"
                aria-label={m.actions.deckFor(`#${slot} ${display?.name ?? cardId}`)}
                onClick={() => designDeckAt(ctx, cardId)}
              >
                {m.actions.deck}
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
