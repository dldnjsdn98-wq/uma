import { useMemo } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import type { CatalogView } from '@uma/data';
import { cardAliases, listedCards, ownership } from '@uma/feature-collection/selectors';
import { includeUnreleased } from '@uma/feature-shell/selectors';
import { ASSET_BASE, todayKst } from '@uma/runtime';
import { Field, ImageCard, Picker, type PickerOption } from '@uma/ui';
import { m } from '../messages.ts';

/** 육성 우마무스메 고르기. 보유한 카드를 앞에 둔다 */
export function CardField({
  catalog,
  value,
  onChange,
}: {
  catalog: CatalogView;
  value: string | null;
  onChange: (cardId: string) => void;
}) {
  const includeUpcoming = includeUnreleased.value;
  const today = todayKst.value;
  const options = useMemo<PickerOption[]>(
    () =>
      [...listedCards(catalog, { includeUpcoming, today })]
        .sort((a, b) => Number(ownership.hasCard(b.id)) - Number(ownership.hasCard(a.id)))
        .map((c) => ({
          value: c.id,
          label: c.display.label,
          keywords: [c.nameJa, ...cardAliases(c.id)],
          prefix: (
            <ImageCard
              alt=""
              src={assetUrl('cards', c.id, 32, ASSET_BASE)}
              size={32}
              owned={ownership.hasCard(c.id)}
            />
          ),
        })),
    // 보유가 바뀌면 다시 만든다(ownership은 시그널을 읽는다)
    [catalog, includeUpcoming, today, ownership.ready.value],
  );
  const current = value ? catalog.card(value) : undefined;
  return (
    <Field label={m.editor.card}>
      {() => (
        <div class="runners-section">
          <div class="runners-row">
            {current && (
              <ImageCard alt="" src={assetUrl('cards', current.id, 48, ASSET_BASE)} size={48} />
            )}
            <span class={current ? 'uma-strong' : 'uma-muted'}>
              {current ? current.display.label : m.editor.cardNone}
            </span>
          </div>
          <Picker
            label={m.editor.cardSearch}
            placeholder={m.editor.cardPlaceholder}
            mode="popover"
            limit={60}
            options={options}
            value={value}
            onChange={onChange}
          />
        </div>
      )}
    </Field>
  );
}
