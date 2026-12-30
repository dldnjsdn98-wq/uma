import { assetUrl } from '@uma/assets';
import type { CardView } from '@uma/data';
import { ASSET_BASE } from '@uma/runtime';
import { IconButton, type PickerOption } from '@uma/ui';
import { cardAliases } from '@uma/feature-collection/selectors';
import { m } from './messages.ts';

/** 의상 고르기 선택지. 이름·일본어 이름·id·별명으로 찾는다 */
export const cardOption = (c: CardView) =>
  ({
    value: c.id,
    label: c.display.label,
    keywords: [c.nameJa, c.id, ...cardAliases(c.id)],
    prefix: cardThumb(c),
  }) satisfies PickerOption;

const cardThumb = (c: CardView) => (
  <img src={assetUrl('cards', c.id, 32, ASSET_BASE)} alt="" width={24} height={24} />
);

/** 고른 의상(그림·이름)과 빼기. 선택 칸은 고른 값을 보여 주지 않아 그 위에 둔다 */
export function ChosenCard({
  card,
  id,
  onRemove,
}: {
  card: CardView | undefined;
  /** 목록에 없는 의상이면 이름 대신 보인다 */
  id: string;
  onRemove: () => void;
}) {
  const name = card?.display.label ?? id;
  return (
    <span class="pln-chosen">
      {card && cardThumb(card)}
      <span class="uma-strong">{name}</span>
      <IconButton icon="close" label={m.actions.removeCard(name)} onClick={onRemove} />
    </span>
  );
}
