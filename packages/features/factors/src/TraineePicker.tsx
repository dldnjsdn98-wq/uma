import { useEffect, useMemo, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { ASSET_BASE } from '@uma/runtime';
import { Button, Dialog, ImageCard, Picker } from '@uma/ui';
import { cardView, loadCards } from './cards.ts';
import { m } from './messages.ts';

/** 개체의 육성마(육성 카드). 가계도와 부모 고르기가 이 값으로 개체를 찾는다(D347) */
export function TraineePicker({
  cardId,
  known,
  disabled,
  onChange,
}: {
  cardId: string | null;
  /** 키운 정보로 아는 육성마. 비워도 저장할 때 이 카드로 채워지므로 비우기를 두지 않는다 */
  known: string | null;
  disabled: boolean;
  onChange: (cardId: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => void loadCards(), []);
  const view = cardView.value;
  const options = useMemo(
    () =>
      open && view
        ? view.cards.map((c) => ({
            value: c.id,
            label: c.display.label,
            keywords: [c.display.name],
          }))
        : [],
    [open, view],
  );
  const id = cardId ?? known;
  const label = id && view ? (view.card(id)?.display.label ?? m.trainee.unknown) : null;
  const pick = (next: string | null) => {
    onChange(next);
    setOpen(false);
  };
  return (
    <>
      <span class="factors-row">
        {id && (
          <ImageCard src={assetUrl('cards', id, 48, ASSET_BASE)} alt={label ?? ''} size={32} />
        )}
        <Button
          size="sm"
          icon={id ? undefined : 'plus'}
          disabled={disabled || !view}
          aria-label={label ? `${m.trainee.title}: ${label}` : m.trainee.pick}
          onClick={() => setOpen(true)}
        >
          {label ?? m.trainee.pick}
        </Button>
      </span>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={m.trainee.title}
        footer={
          cardId && !known ? (
            <Button variant="ghost" onClick={() => pick(null)}>
              {m.trainee.clear}
            </Button>
          ) : undefined
        }
      >
        {open && (
          <Picker
            label={m.trainee.title}
            options={options}
            value={id}
            onChange={pick}
            mode="inline"
            autoFocus
          />
        )}
      </Dialog>
    </>
  );
}
