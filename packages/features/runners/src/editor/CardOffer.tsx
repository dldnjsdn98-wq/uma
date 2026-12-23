import type { CatalogView } from '@uma/data';
import { Button, Chip, ChipGroup } from '@uma/ui';
import { m } from '../messages.ts';

/** 사진에서 찾은 육성 우마무스메. 누르기 전에는 넣지 않고, 이미 고른 카드면 묻지 않는다 */
export function CardOffer({
  cardIds,
  current,
  catalog,
  onCard,
}: {
  cardIds: readonly string[];
  current: string | null;
  catalog: CatalogView;
  onCard: (cardId: string) => void;
}) {
  if (current && cardIds.includes(current)) return null;
  const cards = cardIds.flatMap((id) => {
    const card = catalog.card(id);
    return card ? [{ id, name: `${card.display.title} ${card.display.name}` }] : [];
  });
  const [only] = cards;
  if (!only) return null;
  const action = current ? m.photo.cardChange : m.photo.cardAdd;
  if (cards.length === 1)
    return (
      <div class="runners-row" data-testid="runner-card-offer">
        <span>{m.photo.card(only.name)}</span>
        <Button
          size="sm"
          aria-label={m.photo.cardAction(only.name, action)}
          onClick={() => onCard(only.id)}
        >
          {action}
        </Button>
      </div>
    );
  const label = current ? m.photo.cardPickOther : m.photo.cardPick;
  return (
    <div class="runners-section" data-testid="runner-card-offer">
      <span>{label}</span>
      <ChipGroup label={label}>
        {cards.map((c) => (
          <Chip
            key={c.id}
            aria-label={m.photo.cardAction(c.name, action)}
            onClick={() => onCard(c.id)}
          >
            {c.name}
          </Chip>
        ))}
      </ChipGroup>
    </div>
  );
}
