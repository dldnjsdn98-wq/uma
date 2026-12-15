import { useEffect, useMemo, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { cardAliases } from '@uma/feature-collection/selectors';
import {
  EMPTY_DECK,
  resolveScenario,
  scenarioOptions,
  type TrainingDeck,
} from '@uma/domain/training';
import { includeUnreleased } from '@uma/feature-shell/selectors';
import { ASSET_BASE, todayKst } from '@uma/runtime';
import { Button, Dialog, Field, ImageCard, Picker, Select } from '@uma/ui';
import { deckSelection } from '@uma/feature-deck/selectors';
import { plannerTrainings } from '@uma/feature-planner/selectors';
import { catalog, scenarios } from './data.ts';
import { m } from './messages.ts';
import { applySource, planParentLinks, sourceOptions, type ParentLinks } from './sources.ts';

type Slot = { kind: 'trainee' } | { kind: 'support'; i: number } | { kind: 'parent'; i: number };

const clone = (d: TrainingDeck): TrainingDeck => ({
  ...d,
  supports: [...d.supports],
  parents: [...d.parents],
});

/**
 * 육성 시작·덱 고치기(TRN-01): 시나리오·육성마·서포트 6장·부모 2명. 자동 인식(시작 확인 화면)은 빈 칸만 채운다.
 * [불러오기]: 인자작 덱 기능(T07)의 본육성 덱·인자작 덱, 가계도(T09) 초안의 육성 단계(공개 selector로 읽는다).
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
  /** links: 가계도에서 불러온 부모 칸의 인자 평가 개체 연결(가계도에서 사용자가 연결한 것만) */
  onSave: (deck: TrainingDeck, links: ParentLinks) => void;
}) {
  const [deck, setDeck] = useState<TrainingDeck>(clone(EMPTY_DECK));
  const [links, setLinks] = useState<ParentLinks>([null, null]);
  const [slot, setSlot] = useState<Slot | null>(null);
  useEffect(() => {
    if (open) {
      setDeck(clone(initial ?? EMPTY_DECK));
      setLinks([null, null]);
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

  const sources = sourceOptions(deckSelection.value, plannerTrainings.value);
  const cardName = (id: string | null) =>
    id ? (view?.card(id)?.display.name ?? m.unknownCard) : '';
  const sourceLabel = (o: (typeof sources)[number]) => {
    if (o.kind === 'main') return m.deck.fromMain;
    if (o.kind === 'factor')
      return o.trainee ? `${m.deck.fromFactor} · ${cardName(o.trainee)}` : m.deck.fromFactor;
    const parents = (o.parents ?? []).filter(Boolean).map(cardName).join(', ');
    return `${m.deck.fromPlan} · ${m.deck.depth[o.depth ?? 0] ?? ''} ${cardName(o.trainee)}${parents ? ` (${parents})` : ''}`;
  };
  const load = (value: string) => {
    const o = sources.find((x) => x.value === value);
    if (!o) return;
    setDeck((d) => applySource(d, o.source, deckSelection.value, plannerTrainings.value));
    setLinks(planParentLinks(o.source, plannerTrainings.value));
    setSlot(null);
  };

  // 시나리오: 데이터(출시 표시 규칙으로 거름, 최신이 위). 저장된 값은 예전 이름 문자열이어도 읽힌다
  const current = resolveScenario(deck.scenario, scenarios.value);
  const scenarioValue = current?.id ?? deck.scenario ?? '';
  const scenarioChoices = [
    { value: '', label: '—' },
    ...scenarioOptions(scenarios.value, {
      includeUpcoming: includeUnreleased.value,
      today: todayKst.value,
      current: deck.scenario,
    }).map((s) => ({ value: s.id, label: s.nameKo })),
    // 데이터에 없는 예전 값은 그대로 보여 준다(지우지 않음)
    ...(deck.scenario && !current ? [{ value: deck.scenario, label: deck.scenario }] : []),
  ];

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

  const slotName = (s: Slot) =>
    s.kind === 'trainee'
      ? m.deck.trainee
      : s.kind === 'parent'
        ? m.deck.parentSlot(s.i)
        : m.deck.supportSlot(s.i);
  const tile = (s: Slot, id: string | null, label: string) => {
    const support = s.kind === 'support';
    const name = id ? (support ? view?.support(id) : view?.card(id))?.display.label : undefined;
    return (
      <button
        type="button"
        class={`training-slot${slot && JSON.stringify(slot) === JSON.stringify(s) ? ' training-slot--active' : ''}`}
        onClick={() => setSlot(s)}
        aria-label={`${slotName(s)}: ${name ?? m.deck.pick}`}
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
        <Button variant="primary" onClick={() => onSave(deck, links)}>
          {initial ? m.deck.apply : m.deck.save}
        </Button>
      }
    >
      <div class="training-deck">
        {sources.length > 0 && (
          <Field label={m.deck.load} help={m.deck.loadHelp}>
            {(id) => (
              <Select
                id={id}
                value=""
                onChange={load}
                options={[
                  { value: '', label: m.deck.loadPick },
                  ...sources.map((o) => ({ value: o.value, label: sourceLabel(o) })),
                ]}
              />
            )}
          </Field>
        )}
        <Field label={m.deck.scenario}>
          {(id) => (
            <Select
              id={id}
              value={scenarioValue}
              onChange={(v) => setDeck((d) => ({ ...d, scenario: v || null }))}
              options={scenarioChoices}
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
