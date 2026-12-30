/** 추천 덱 6장: 그림 전체, 이름, 새로 챙기는 스킬 수. 누르면 상세가 열린다(돌파는 상세와 '카드별 스킬'에 있다) */
import { assetUrl } from '@uma/assets';
import { ASSET_BASE } from '@uma/runtime';
import { Button, SlotTray } from '@uma/ui';
import { cm } from './cases/messages.ts';
import { supportLabel } from './labels.ts';
import { m } from './messages.ts';
import type { Design, DesignContext } from './model.ts';

export function DeckCards({
  ctx,
  design,
  onPick,
}: {
  ctx: DesignContext;
  design: Design;
  onPick: (cardId: string) => void;
}) {
  const { data, state } = ctx;
  return (
    <SlotTray
      label={m.deckLabel(design.slots.filter(Boolean).length, design.coverage.ratio)}
      slots={design.slots.map((row) => {
        if (!row) return null;
        const marks = [
          row.rental && m.slot.rental,
          state.locked.includes(row.cardId) && m.slot.locked,
        ].filter(Boolean);
        return {
          name: data.catalog.support(row.cardId)?.display.name ?? row.cardId,
          image: assetUrl('supports', row.cardId, 112, ASSET_BASE),
          note: m.slot.skills(row.gains.length),
          ...(marks.length > 0 && { badge: marks.join(', ') }),
        };
      })}
      onSelect={(i) => {
        const row = design.slots[i];
        if (row) onPick(row.cardId);
      }}
    />
  );
}

/** 카드마다 고를 이벤트 선택지 수. 자동 단계는 고를 것이 없어 세지 않는다 */
export const choiceCards = (design: Design) =>
  design.slots.flatMap((row) => {
    const n = design.choices.filter((c) => c.cardId === row?.cardId && !c.auto).length;
    return row && n ? [{ cardId: row.cardId, n }] : [];
  });

export function ChoiceLines({
  data,
  design,
  onPick,
}: {
  data: DesignContext['data'];
  design: Design;
  onPick: (cardId: string) => void;
}) {
  return (
    <ul class="deck-lines">
      {choiceCards(design).map(({ cardId, n }) => (
        <li key={cardId} class="deck-line">
          <span>{supportLabel(data, cardId)}</span>
          <span class="deck-line__end">
            <Button size="sm" onClick={() => onPick(cardId)}>
              {cm.chosenCount(n)}
            </Button>
          </span>
        </li>
      ))}
    </ul>
  );
}
