import { assetUrl } from '@uma/assets';
import type { CardView } from '@uma/data';
import { ASSET_BASE } from '@uma/runtime';
import type { PickerOption } from '@uma/ui';
import { cardAliases } from '@uma/feature-collection/selectors';

/** 의상 고르기 선택지. 이름·일본어 이름·id·별명으로 찾는다 */
export const cardOption = (c: CardView) =>
  ({
    value: c.id,
    label: c.display.label,
    keywords: [c.nameJa, c.id, ...cardAliases(c.id)],
  }) satisfies PickerOption;

export const cardThumb = (c: CardView) => (
  <img src={assetUrl('cards', c.id, 32, ASSET_BASE)} alt="" width={24} height={24} />
);
