import { useMemo } from 'preact/hooks';
import { plannedPicks } from '@uma/domain/deck';
import { Button, Skeleton } from '@uma/ui';
import { Legend } from '../Legend.tsx';
import type { DesignContext } from '../model.ts';
import { cm } from './messages.ts';
import { PickLine } from './PickLine.tsx';
import { useSupportEvents } from './useCases.ts';
import './cases.css';

/** 덱에 적용한 카드에서 정해 둔 이벤트 선택지(D93). 자동 단계는 고를 것이 아니라 '자동 발생'으로 보인다 */
export function ChosenEvents({ ctx, cardId }: { ctx: DesignContext; cardId: string }) {
  const { eventChoices } = ctx.state;
  const choices = useMemo(
    () => eventChoices.filter((c) => c.cardId === cardId),
    [eventChoices, cardId],
  );
  const ids = useMemo(() => (choices.length ? [cardId] : []), [choices, cardId]);
  const { events, error, retry } = useSupportEvents(ids);
  if (!choices.length) return null;
  const picks = events && plannedPicks(events.byCard.get(cardId) ?? [], choices);
  return (
    <section class="deck-section" aria-labelledby="deck-chosen">
      <h3 id="deck-chosen" class="deck-h">
        {cm.chosen}
      </h3>
      {error ? (
        <div class="deck-row" role="alert">
          {cm.failed}
          <Button size="sm" onClick={retry}>
            {cm.retry}
          </Button>
        </div>
      ) : !picks ? (
        <Skeleton lines={2} />
      ) : picks.length === 0 ? (
        <p class="uma-muted">{cm.chosenGone}</p>
      ) : (
        <>
          {picks.some((p) => p.mayEndChain) && (
            <Legend
              items={[{ tone: 'warn', icon: 'warning', label: cm.mayEnd, help: cm.mayEndHelp }]}
            />
          )}
          <ul class="deck-case__picks">
            {picks.map((p) => (
              <PickLine key={p.eventId} data={ctx.data} pick={p} />
            ))}
          </ul>
        </>
      )}
      {events?.attribution && <p class="uma-muted">{events.attribution}</p>}
    </section>
  );
}
