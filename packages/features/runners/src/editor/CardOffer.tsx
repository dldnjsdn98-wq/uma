import type { CardView, CatalogView } from '@uma/data';
import { Button, Chip, ChipGroup } from '@uma/ui';
import { m } from '../messages.ts';

/** "[칭호] 이름" */
export const cardTitle = ({ display }: Pick<CardView, 'display'>) =>
  `${display.title} ${display.name}`;

/** 사진에서 찾은 육성 우마무스메. 누르기 전에는 넣지 않고, 이미 고른 카드면 묻지 않는다 */
export function CardOffer({
  cardIds,
  current,
  catalog,
  onCard,
  onValuesOnly,
}: {
  cardIds: readonly string[];
  current: string | null;
  catalog: CatalogView;
  onCard: (cardId: string) => void;
  /** 값을 아직 넣지 않았을 때: 카드는 두고 값만 넣는다 */
  onValuesOnly?: (() => void) | undefined;
}) {
  // 같은 카드인데 저장에 실패해 값을 못 넣었으면 다시 넣을 단추만 준다
  const same = current != null && cardIds.includes(current);
  if (same && !onValuesOnly) return null;
  const cards = (same ? [current] : cardIds).flatMap((id) => {
    const card = catalog.card(id);
    return card ? [{ id, name: cardTitle(card) }] : [];
  });
  const [only] = cards;
  if (!only) return null;
  const action = current ? m.photo.cardChange : m.photo.cardAdd;
  const valuesOnly = onValuesOnly && (
    <Button size="sm" onClick={onValuesOnly}>
      {m.photo.valuesOnly}
    </Button>
  );
  if (cards.length === 1)
    return (
      <div class="runners-row" data-testid="runner-card-offer">
        <span>{m.photo.card(only.name)}</span>
        <div class="runners-row">
          {!same && (
            <Button
              size="sm"
              aria-label={m.photo.cardAction(only.name, action)}
              onClick={() => onCard(only.id)}
            >
              {action}
            </Button>
          )}
          {valuesOnly}
        </div>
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
      {valuesOnly && <div class="runners-row">{valuesOnly}</div>}
    </div>
  );
}
