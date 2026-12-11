import { useEffect, useMemo, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { cardAliases } from '@uma/feature-collection/selectors';
import { EMPTY_DECK, type TrainingDeck } from '@uma/domain/training';
import { ASSET_BASE } from '@uma/runtime';
import { Button, Dialog, Field, ImageCard, Picker, Select } from '@uma/ui';
import { catalog } from './data.ts';
import { m } from './messages.ts';

type Slot = { kind: 'trainee' } | { kind: 'support'; i: number } | { kind: 'parent'; i: number };

const clone = (d: TrainingDeck): TrainingDeck => ({
  ...d,
  supports: [...d.supports],
  parents: [...d.parents],
});

/**
 * 육성 시작·덱 고치기(TRN-01): 시나리오·육성마·서포트 6장·부모 2명. 자동 인식(시작 확인 화면)은 빈 칸만 채운다.
 * 인자작 덱(T07)·가계도(T09)에서 불러오기는 그 기능이 공개 selector를 내면 붙인다.
 */
export function DeckDialog({
  open,
  initial,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: TrainingDeck | null;
  onClose: () => void;
  onSave: (deck: TrainingDeck) => void;
}) {
  const [deck, setDeck] = useState<TrainingDeck>(clone(EMPTY_DECK));
  const [slot, setSlot] = useState<Slot | null>(null);
  useEffect(() => {
    if (open) {
      setDeck(clone(initial ?? EMPTY_DECK));
      setSlot(null);
    }
  }, [open]);
  const view = catalog.value;
  const options = useMemo(() => {
    if (!view) return { cards: [], supports: [] };
    return {
      cards: view.cards.map((c) => ({
        value: c.id,
        label: c.display.label,
        keywords: [c.display.name, ...cardAliases(c.id)],
      })),
      supports: view.supports
        .filter((s) => s.rarity >= 2)
        .map((s) => ({
          value: s.id,
          label: s.display.label,
          keywords: [s.display.name],
          description: s.type,
        })),
    };
  }, [view]);

  const set = (id: string | null) => {
    if (!slot) return;
    setDeck((d) => {
      const n = clone(d);
      if (slot.kind === 'trainee') n.trainee = id;
      else if (slot.kind === 'support') n.supports[slot.i] = id;
      else n.parents[slot.i] = id;
      return n;
    });
    setSlot(null);
  };

  const tile = (s: Slot, id: string | null, label: string) => {
    const support = s.kind === 'support';
    const name = id ? (support ? view?.support(id) : view?.card(id))?.display.label : undefined;
    return (
      <button
        type="button"
        class={`training-slot${slot && JSON.stringify(slot) === JSON.stringify(s) ? ' training-slot--active' : ''}`}
        onClick={() => setSlot(s)}
        aria-label={`${label}: ${name ?? m.deck.pick}`}
      >
        <ImageCard
          alt={name ?? label}
          src={id ? assetUrl(support ? 'supports' : 'cards', id, 72, ASSET_BASE) : undefined}
          size={support ? 48 : 72}
          ratio={support ? 0.75 : 1}
        />
        <span class="uma-muted">{label}</span>
      </button>
    );
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? m.deck.edit : m.deck.title}
      size="lg"
      footer={
        <Button variant="primary" onClick={() => onSave(deck)}>
          {initial ? m.deck.apply : m.deck.save}
        </Button>
      }
    >
      <div class="training-deck">
        <Field label={m.deck.scenario}>
          {(id) => (
            <Select
              id={id}
              value={deck.scenario ?? ''}
              onChange={(v) => setDeck((d) => ({ ...d, scenario: v || null }))}
              options={[
                { value: '', label: '—' },
                ...m.deck.scenarios.map((s) => ({ value: s, label: s })),
              ]}
            />
          )}
        </Field>
        <div class="training-deck__row">
          <div class="training-deck__group">
            <strong>{m.deck.trainee}</strong>
            {tile({ kind: 'trainee' }, deck.trainee, m.deck.trainee)}
          </div>
          <div class="training-deck__group">
            <strong>{m.deck.parents}</strong>
            <div class="training-deck__slots">
              {deck.parents.map((id, i) => tile({ kind: 'parent', i }, id, m.deck.slot(i)))}
            </div>
          </div>
        </div>
        <div class="training-deck__group">
          <strong>{m.deck.supports}</strong>
          <div class="training-deck__slots">
            {deck.supports.map((id, i) => tile({ kind: 'support', i }, id, m.deck.slot(i)))}
          </div>
        </div>
        <p class="uma-muted">{m.deck.auto}</p>
        {slot && (
          <div class="training-deck__picker">
            <Picker
              label={m.deck.pick}
              options={slot.kind === 'support' ? options.supports : options.cards}
              value={null}
              onChange={(v) => set(v)}
              mode="inline"
              autoFocus
            />
            <Button size="sm" variant="ghost" onClick={() => set(null)}>
              {m.deck.clear}
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}
