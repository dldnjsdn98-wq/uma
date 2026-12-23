import { useMemo, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { scenarioOptions } from '@uma/domain/training';
import type { FactorIndividual, FactorRaising, FactorRaisingInput } from '@uma/schema/factors';
import { deckSelection } from '@uma/feature-deck/selectors';
import { includeUnreleased } from '@uma/feature-shell/selectors';
import { ASSET_BASE, todayKst } from '@uma/runtime';
import { Button, Dialog, Field, ImageCard, Picker, Select, toast } from '@uma/ui';
import { clearRaising, saveRaising } from '../raising.ts';
import { deps, individuals } from '../state.ts';
import type { OriginData } from './data.ts';
import { om } from './messages.ts';
import { emptyRaising, isEmptyRaising } from './model.ts';

type Slot = { kind: 'trainee' } | { kind: 'support' | 'parent'; index: number };

const replaceAt = <T,>(list: readonly T[], index: number, value: T): T[] =>
  list.map((x, i) => (i === index ? value : x));

/** 키운 정보 고르기: 인자작 덱에서 불러오거나 칸마다 고른다. 모두 비우고 저장하면 지운다 */
export function RaisingDialog({
  individual,
  raising,
  data,
  onClose,
}: {
  individual: FactorIndividual;
  raising: FactorRaising | undefined;
  data: OriginData;
  onClose: () => void;
}) {
  const others = individuals.value.filter((i) => i.id !== individual.id);
  const [value, setValue] = useState<FactorRaisingInput>(() => {
    if (!raising) return emptyRaising(individual.cardId);
    const { updatedAt: _, ...input } = raising;
    // 지워진 부모는 빈 칸으로 연다
    const parents = input.parents.map((p) => (others.some((o) => o.id === p) ? p : null));
    return { ...input, parents };
  });
  const [slot, setSlot] = useState<Slot | null>(null);
  const [busy, setBusy] = useState(false);
  const edit = (next: Partial<FactorRaisingInput>, source = 'manual') =>
    setValue((v) => ({ ...v, ...next, source }));

  const cards = useMemo(
    () =>
      data.view.cards.map((c) => ({
        value: c.id,
        label: c.display.label,
        keywords: [c.display.name],
      })),
    [data],
  );
  const supports = useMemo(
    () =>
      data.view.supports.map((s) => ({
        value: s.id,
        label: s.display.label,
        keywords: [s.display.name],
      })),
    [data],
  );
  const optionsFor = (s: Slot) => {
    if (s.kind === 'trainee') return cards;
    if (s.kind === 'support') return supports;
    const other = value.parents[1 - s.index];
    return others.filter((o) => o.id !== other).map((o) => ({ value: o.id, label: o.name }));
  };

  const set = (id: string | null) => {
    if (!slot) return;
    if (slot.kind === 'trainee') edit({ trainee: id });
    else if (slot.kind === 'support') edit({ supports: replaceAt(value.supports, slot.index, id) });
    else edit({ parents: replaceAt(value.parents, slot.index, id) });
    setSlot(null);
  };

  const deck = deckSelection.value;
  const canLoad = !!deck && (deck.trainee !== null || deck.factorDeck.some((x) => x !== null));
  const loadDeck = () => {
    if (!deck) return;
    edit(
      {
        trainee: deck.trainee ?? value.trainee,
        // 덱에 육성마만 정해져 있으면 고른 서포트를 지우지 않는다
        ...(deck.factorDeck.some((x) => x !== null)
          ? { supports: value.supports.map((_, i) => deck.factorDeck[i] ?? null) }
          : {}),
        // 힌트는 육성 기록의 것이라 다른 덱을 불러오면 맞지 않는다
        hintSkillIds: [],
      },
      'deck',
    );
    setSlot(null);
  };

  const save = async () => {
    setBusy(true);
    try {
      if (isEmptyRaising(value)) {
        await clearRaising(deps(), individual.id);
        if (raising) toast.success(om.cleared);
      } else {
        await saveRaising(deps(), { individualId: individual.id, raising: value });
        toast.success(om.saved);
      }
      onClose();
    } catch {
      toast.error(om.saveFailed);
      setBusy(false);
    }
  };

  const tile = (s: Slot, id: string | null, label: string) => {
    const name =
      id === null
        ? undefined
        : s.kind === 'trainee'
          ? (data.view.card(id)?.display.label ?? om.unknownCard)
          : (data.view.support(id)?.display.label ?? om.unknownCard);
    const support = s.kind === 'support';
    return (
      <button
        type="button"
        class="factors-slot"
        aria-label={`${label}: ${name ?? om.pick}`}
        onClick={() => setSlot(s)}
      >
        <ImageCard
          alt={name ?? label}
          src={id ? assetUrl(support ? 'supports' : 'cards', id, 72, ASSET_BASE) : undefined}
          size={support ? 48 : 72}
          ratio={support ? 0.75 : 1}
          selected={slot?.kind === s.kind && (!support || slotIndex(slot) === slotIndex(s))}
        />
        <span class="uma-muted">{label}</span>
      </button>
    );
  };
  const options = slot ? optionsFor(slot) : [];

  return (
    <Dialog
      open
      onClose={onClose}
      title={om.raising}
      size="lg"
      footer={
        <>
          <Button
            variant="ghost"
            disabled={busy || isEmptyRaising(value)}
            onClick={() => {
              setValue(emptyRaising());
              setSlot(null);
            }}
          >
            {om.clearAll}
          </Button>
          <Button variant="primary" disabled={busy} onClick={save}>
            {om.save}
          </Button>
        </>
      }
    >
      <div class={`factors-stack${slot ? ' factors-raise--picking' : ''}`}>
        <div class="factors-row">
          <Field label={om.scenario}>
            {(id) => (
              <Select
                id={id}
                value={value.scenario ?? ''}
                onChange={(v) => edit({ scenario: v || null })}
                options={[
                  { value: '', label: om.none },
                  ...scenarioOptions(data.scenarios, {
                    includeUpcoming: includeUnreleased.value,
                    today: todayKst.value,
                    current: value.scenario,
                  }).map((s) => ({ value: s.id, label: s.nameKo })),
                ]}
              />
            )}
          </Field>
          {canLoad && (
            <Button size="sm" onClick={loadDeck}>
              {om.loadDeck}
            </Button>
          )}
        </div>
        <div class="factors-slots">{tile({ kind: 'trainee' }, value.trainee, om.trainee)}</div>
        <div class="factors-slots">
          {value.supports.map((id, index) =>
            tile({ kind: 'support', index }, id, om.support(index)),
          )}
        </div>
        <div class="factors-row">
          {value.parents.map((id, index) => (
            <Button
              key={index}
              size="sm"
              aria-label={`${om.parent(index)}: ${others.find((o) => o.id === id)?.name ?? om.pick}`}
              onClick={() => setSlot({ kind: 'parent', index })}
            >
              {om.parent(index)}: {others.find((o) => o.id === id)?.name ?? om.none}
            </Button>
          ))}
        </div>
        {value.hintSkillIds.length > 0 && (
          <span class="uma-muted">{om.hints(value.hintSkillIds.length)}</span>
        )}
        {slot && (
          <div class="factors-stack factors-raise__picker">
            {options.length > 0 ? (
              <Picker
                key={`${slot.kind}${slotIndex(slot)}`}
                label={slotLabel(slot)}
                options={options}
                value={null}
                onChange={set}
                mode="inline"
                autoFocus
              />
            ) : (
              <p class="uma-muted">{om.noParents}</p>
            )}
            <div class="factors-row">
              <Button size="sm" variant="ghost" onClick={() => set(null)}>
                {om.clearSlot}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSlot(null)}>
                {om.cancelPick}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}

const slotIndex = (s: Slot) => (s.kind === 'trainee' ? 0 : s.index);
const slotLabel = (s: Slot) =>
  s.kind === 'trainee'
    ? om.trainee
    : s.kind === 'support'
      ? om.support(s.index)
      : om.parent(s.index);
