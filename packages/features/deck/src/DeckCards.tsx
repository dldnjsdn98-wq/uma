import { assetUrl } from '@uma/assets';
import { ASSET_BASE } from '@uma/runtime';
import { Badge, ImageCard } from '@uma/ui';
import { supportLabel } from './labels.ts';
import { m } from './messages.ts';
import { isUnsetInDeck, type Design, type DesignContext } from './model.ts';

/** 추천 덱 6장. 얻는 스킬은 수만 보이고, 누르면 상세가 열린다 */
export function DeckCards({
  ctx,
  design,
  selected,
  onPick,
}: {
  ctx: DesignContext;
  design: Design;
  /** 상세가 열린 카드 */
  selected: string | null;
  onPick: (cardId: string) => void;
}) {
  const { data, state } = ctx;
  return (
    <div
      role="group"
      aria-label={m.deckLabel(design.slots.filter(Boolean).length, design.coverage.ratio)}
    >
      <ol class="deck-cards">
        {design.slots.map((row, i) => {
          if (!row)
            return (
              <li key={`empty-${i}`} class="uma-muted">
                {m.slot.label(i)} {m.slot.empty}
              </li>
            );
          const support = data.catalog.support(row.cardId);
          return (
            <li key={row.cardId}>
              <ImageCard
                src={assetUrl('supports', row.cardId, 72, ASSET_BASE)}
                alt={supportLabel(data, row.cardId)}
                title={support?.display.name}
                subtitle={m.slot.gains(row.gains.length)}
                size={72}
                owned={row.owned || row.rental}
                limitBreak={isUnsetInDeck(ctx, row) ? null : row.step}
                selected={selected === row.cardId}
                onClick={() => onPick(row.cardId)}
                overlay={
                  <span class="deck-slot__badges">
                    {row.rental && <Badge tone="accent">{m.slot.rental}</Badge>}
                    {state.locked.includes(row.cardId) && (
                      <Badge icon="check">{m.slot.locked}</Badge>
                    )}
                  </span>
                }
              />
            </li>
          );
        })}
      </ol>
    </div>
  );
}
