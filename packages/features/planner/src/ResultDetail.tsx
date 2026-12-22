import { assetUrl } from '@uma/assets';
import { individualIdOf, type TopEntry } from '@uma/domain/lineage';
import { newTrainingSlots, type Alternative } from '@uma/domain/lineage-search';
import { ASSET_BASE } from '@uma/runtime';
import { Badge, Button, Chip, HelpIcon, ImageCard, Stat, StatRow } from '@uma/ui';
import { canDesignDeck, sendToDeck } from './actions.ts';
import type { PlannerCtx } from './context.ts';
import { m } from './messages.ts';
import { slotEntry, topOf, type Objective } from './result-model.ts';

/** 고른 안의 근거: 점수 내역, 목표 스킬, 대여, 새로 육성할 개체, 실제 개체 */
export function ResultDetail({
  ctx,
  alt,
  objective,
}: {
  ctx: PlannerCtx;
  alt: Alternative;
  objective: Objective;
}) {
  const top = topOf(ctx, alt);
  const coverage = objective.coverage(top);
  const fresh = newTrainingSlots(alt.plan, top);
  return (
    <div class="pln-section">
      <h3 class="pln-h">{m.result.why}</h3>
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
      {alt.rentalStages.length > 0 && (
        <div class="pln-row">
          <strong>{m.result.rentals}</strong>
          {alt.rentalStages.map((r) => (
            <Badge key={r.position} tone="neutral">
              #{r.position}{' '}
              {
                ctx.card(alt.plan.nodes.find((n) => n.index === r.position)?.cardId ?? '')?.display
                  .name
              }
            </Badge>
          ))}
        </div>
      )}
      <strong>{m.result.newList}</strong>
      <NewTrainings ctx={ctx} slots={fresh} top={top} />
      {alt.slots.some((k) => individualIdOf(k)) && (
        <div class="pln-row">
          <strong>{m.result.individual}</strong>
          {alt.slots
            .filter((k) => individualIdOf(k))
            .map((k) => (
              <Badge key={k} tone="accent">
                #{alt.slots.indexOf(k)} {slotEntry(ctx, k).individual?.name}
              </Badge>
            ))}
        </div>
      )}
    </div>
  );
}

/** 새로 육성할 개체와 그 개체의 인자작 덱 설계 */
function NewTrainings({
  ctx,
  slots,
  top,
}: {
  ctx: PlannerCtx;
  slots: readonly number[];
  top: readonly (TopEntry | null)[];
}) {
  if (!slots.length) return <span>{m.result.none}</span>;
  const whiteTargets = ctx.inputs.targets.filter((t) => !t.cards).map((t) => t.id);
  return (
    <ul class="pln-lines">
      {slots.map((i) => {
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
  );
}
