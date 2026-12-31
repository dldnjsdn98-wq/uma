import { useMemo, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import type { CatalogView } from '@uma/data';
import { cardAliases } from '@uma/feature-collection/selectors';
import {
  EMPTY_DECK,
  resolveScenario,
  scenarioOptions,
  type AptitudeEdits,
  type DeckSlotRef,
  type PlannedChoice,
  type RaceEntry,
  type TrainingDeck,
  type TrainingPurpose,
} from '@uma/domain/training';
import { includeUnreleased } from '@uma/feature-shell/selectors';
import { ASSET_BASE, todayKst } from '@uma/runtime';
import { Button, Dialog, Field, ImageCard, Picker, Select } from '@uma/ui';
import { deckSelection } from '@uma/feature-deck/selectors';
import { plannerTrainings } from '@uma/feature-planner/selectors';
import { catalog, scenarios } from './data.ts';
import { m } from './messages.ts';
import { slotLabel } from './model.ts';
import { lastScenario } from './last-scenario.ts';
import { AptitudeField, EntriesField, PurposePick } from './RunPlan.tsx';
import { aptitudesFor } from './run-aptitudes.ts';
import { canLinkPlanned, keepsLink, records, state } from './state.ts';
import {
  applySource,
  planParentLinks,
  sourceChoices,
  sourceOptions,
  type ParentLinks,
  type SourceOption,
} from './sources.ts';

const clone = (d: TrainingDeck): TrainingDeck => ({
  ...d,
  supports: [...d.supports],
  parents: [...d.parents],
});

/** 창에서 바꾼 칸만 지금 덱에 옮긴다: 열어 둔 사이 화면에서 읽은 칸을 빈 칸으로 지우지 않는다(D239) */
function changedOnto(now: TrainingDeck, opened: TrainingDeck, deck: TrainingDeck): TrainingDeck {
  type Id = string | null;
  const pick = (cur: Id, was: Id, next: Id) => (next === was ? cur : next);
  const each = (cur: readonly Id[], was: readonly Id[], next: readonly Id[]) =>
    next.map((v, i) => pick(cur[i] ?? null, was[i] ?? null, v));
  return {
    scenario: pick(now.scenario, opened.scenario, deck.scenario),
    trainee: pick(now.trainee, opened.trainee, deck.trainee),
    supports: each(now.supports, opened.supports, deck.supports),
    parents: each(now.parents, opened.parents, deck.parents),
  };
}

/** 칸에 넣을 카드 선택지. R 서포트는 맨 뒤에 둔다: 처음 보이는 목록은 그대로이고, 검색하면 나온다 */
function usePickerOptions(view: CatalogView | null) {
  return useMemo(() => {
    if (!view) return { cards: [], supports: [] };
    return {
      cards: view.cards.map((c) => ({
        value: c.id,
        label: c.display.label,
        keywords: [c.display.name, ...cardAliases(c.id)],
      })),
      supports: [
        ...view.supports.filter((s) => s.rarity >= 2),
        ...view.supports.filter((s) => s.rarity < 2),
      ].map((s) => ({
        value: s.id,
        label: s.display.label,
        keywords: [s.display.name],
        description: [s.rarity < 2 && 'R', m.deck.types[s.type]].filter(Boolean).join(' · '),
      })),
    };
  }, [view]);
}

/** [불러오기] 목록의 이름: 본육성 덱·인자작 덱·가계도 단계 */
function sourceLabel(o: SourceOption, view: CatalogView | null): string {
  const cardName = (id: string | null) =>
    id ? (view?.card(id)?.display.name ?? m.unknownCard) : '';
  if (o.kind === 'main') return m.deck.fromMain;
  if (o.kind === 'factor')
    return o.trainee ? `${m.deck.fromFactor} · ${cardName(o.trainee)}` : m.deck.fromFactor;
  const parents = (o.parents ?? []).filter(Boolean).map(cardName).join(', ');
  return `${m.deck.fromPlan} · ${m.deck.depth[o.depth ?? 0] ?? ''} ${cardName(o.trainee)}${parents ? ` (${parents})` : ''}`;
}

/** 시나리오 선택지: 데이터(출시 표시 규칙으로 거름, 최신이 위). 저장된 값은 예전 이름 문자열이어도 읽힌다 */
function scenarioSelect(saved: string | null) {
  const current = resolveScenario(saved, scenarios.value);
  return {
    value: current?.id ?? saved ?? '',
    options: [
      { value: '', label: '—' },
      ...scenarioOptions(scenarios.value, {
        includeUpcoming: includeUnreleased.value,
        today: todayKst.value,
        current: saved,
      }).map((s) => ({ value: s.id, label: s.nameKo })),
      // 데이터에 없는 예전 값은 그대로 보여 준다(지우지 않음)
      ...(saved && !current ? [{ value: saved, label: saved }] : []),
    ],
  };
}

const idAt = (d: TrainingDeck, s: DeckSlotRef): string | null =>
  s.kind === 'trainee'
    ? d.trainee
    : ((s.kind === 'support' ? d.supports : d.parents)[s.index] ?? null);

/** 이 칸 다음에 고를 빈 칸. 육성마 다음은 서포트. 없으면 null */
function nextEmpty(d: TrainingDeck, s: DeckSlotRef): DeckSlotRef | null {
  if (s.kind === 'parent') {
    const index = s.index === 0 ? 1 : 0;
    return d.parents[index] ? null : { kind: 'parent', index };
  }
  const from = s.kind === 'support' ? s.index : -1;
  const empty = d.supports.flatMap((id, i) => (id || i === from ? [] : [i]));
  const index = empty.find((i) => i > from) ?? empty[0];
  return index === undefined ? null : { kind: 'support', index };
}

function SlotTile({
  slot,
  id,
  label,
  active,
  onPick,
}: {
  slot: DeckSlotRef;
  id: string | null;
  label: string;
  active: boolean;
  onPick: () => void;
}) {
  const view = catalog.value;
  const support = slot.kind === 'support';
  const name = id ? (support ? view?.support(id) : view?.card(id))?.display.label : undefined;
  return (
    <button
      type="button"
      class={`training-slot${active ? ' training-slot--active' : ''}`}
      onClick={onPick}
      aria-label={`${slotLabel(slot)}: ${name ?? m.deck.pick}`}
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
}

/**
 * 육성 시작·덱 고치기(TRN-01): 시나리오·육성마·서포트 6장·부모 2명. 자동 인식(시작 확인 화면)은 빈 칸만 채운다.
 * [불러오기]: 인자작 덱 기능(T07)의 본육성 덱·인자작 덱, 가계도(T09) 초안의 육성 단계(공개 selector로 읽는다).
 */
export function DeckDialog({ open, ...rest }: DeckDialogProps) {
  return open ? <DeckForm {...rest} /> : null;
}

/** 육성 목적과 출주표 */
export interface RunPlan {
  purpose: TrainingPurpose | null;
  entries: readonly RaceEntry[];
  /** 고친 적성. 육성마를 바꾸면 비운다 */
  aptitudes: AptitudeEdits;
  /** 목적을 사용자가 직접 골랐다: 덱을 불러와도 바꾸지 않는다 */
  decided: boolean;
}
const EMPTY_PLAN: RunPlan = { purpose: null, entries: [], aptitudes: {}, decided: false };

interface DeckDialogProps {
  open: boolean;
  initial: TrainingDeck | null;
  /** 지금 육성의 목적과 출주표(고칠 때) */
  plan?: RunPlan;
  onClose: () => void;
  /** links: 가계도에서 불러온 부모 칸의 인자 평가 개체 연결(가계도에서 사용자가 연결한 것만) */
  onSave: (
    deck: TrainingDeck,
    links: ParentLinks,
    /** 덱에서 정한 이벤트 선택지(불러왔을 때만, 아니면 null = 그대로) */
    choices: readonly PlannedChoice[] | null,
    /** 바꾼 것만 */
    plan: Partial<RunPlan>,
    /** 미리 채운 시나리오를 그대로 두었으면 그것(deck에는 넣지 않는다): 시작 화면에서 읽으면 그쪽이 맞다 */
    guess: string | null,
  ) => void;
}

/** 열 때마다 새로 만든다. 연 뒤에 effect로 비우면 그 사이에 고른 칸이 지워진다(D155) */
function DeckForm({ initial, plan = EMPTY_PLAN, onClose, onSave }: Omit<DeckDialogProps, 'open'>) {
  // 새로 시작할 때 시나리오는 지난번 것이다. 대개 같은 시나리오를 이어서 한다
  const [opened] = useState<TrainingDeck>(() =>
    clone(initial ?? { ...EMPTY_DECK, scenario: lastScenario(records.value, scenarios.value) }),
  );
  const [deck, setDeck] = useState(opened);
  const [links, setLinks] = useState<ParentLinks>([null, null]);
  const [choices, setChoices] = useState<readonly PlannedChoice[] | null>(null);
  const [slot, setSlot] = useState<DeckSlotRef | null>(null);
  const [planned] = useState(plan);
  const [purpose, setPurpose] = useState(planned.purpose);
  const [decided, setDecided] = useState(planned.decided);
  const [entries, setEntries] = useState(planned.entries);
  const [aptitudes, setAptitudes] = useState(planned.aptitudes);
  /** 고친 적성은 그 육성마의 것이다 */
  const dropAptitudes = () => setAptitudes((a) => (Object.keys(a).length ? {} : a));
  const view = catalog.value;
  const options = usePickerOptions(view);

  const sources = sourceOptions(deckSelection.value, plannerTrainings.value);
  const load = (value: string) => {
    const o = sources.find((x) => x.value === value);
    if (!o) return;
    const next = applySource(deck, o.source, deckSelection.value, plannerTrainings.value);
    if (next.trainee !== deck.trainee) dropAptitudes();
    setDeck(next);
    // 덱은 부모를 바꾸지 않는다: 가계도에서 불러온 연결을 그대로 둔다(D247)
    if (o.source.kind === 'plan') setLinks(planParentLinks(o.source, plannerTrainings.value));
    setChoices((cur) => sourceChoices(o.source, deckSelection.value) ?? cur);
    // 덱을 불러오면 그 덱의 목적을 함께 정한다: 나중에 덱 화면에서 다른 덱을 골라도 이 육성의 목적은 그대로다.
    // 가계도는 단계마다 달라 그대로 둔다
    if (o.source.kind !== 'plan' && !decided) setPurpose(o.source.kind);
    setSlot(null);
  };

  // 저장할 때와 같은 연결로 셈한다: 가계도에서 불러온 것 가운데 쓸 수 있는 것, 없으면 지금 육성의 연결
  const linkOf = (id: string | null, i: number) => {
    if (id && canLinkPlanned(id, deck.parents[i])) return id;
    const now = initial && state.value.parentLinks[i];
    const card = deck.parents[i] ?? null;
    return now && keepsLink(now, initial.parents[i] ?? null, card) ? now : null;
  };
  const auto = aptitudesFor(deck.trainee, links.map(linkOf), {});
  const scenario = scenarioSelect(deck.scenario);
  const guessed = !initial && !!opened.scenario && deck.scenario === opened.scenario;

  const set = (id: string | null) => {
    if (!slot) return;
    setDeck((d) => {
      const n = clone(d);
      if (slot.kind === 'trainee') n.trainee = id;
      else if (slot.kind === 'support') n.supports[slot.index] = id;
      else n.parents[slot.index] = id;
      return n;
    });
    if (slot.kind === 'trainee' && id !== deck.trainee) dropAptitudes();
    // 빈 칸을 채웠으면 같은 줄의 다음 빈 칸으로 이어 간다. 고쳤거나 비웠으면 닫는다
    setSlot(id && !idAt(deck, slot) ? nextEmpty(deck, slot) : null);
  };

  const tile = (s: DeckSlotRef, id: string | null, label: string) => (
    <SlotTile
      slot={s}
      id={id}
      label={label}
      active={slot !== null && JSON.stringify(slot) === JSON.stringify(s)}
      onPick={() => setSlot(s)}
    />
  );

  return (
    <Dialog
      open
      onClose={onClose}
      title={initial ? m.deck.edit : m.deck.title}
      size="lg"
      footer={
        <Button
          variant="primary"
          onClick={() =>
            onSave(
              initial
                ? changedOnto(initial, opened, deck)
                : { ...deck, scenario: guessed ? null : deck.scenario },
              links,
              choices,
              {
                ...((purpose !== planned.purpose || decided !== planned.decided) && {
                  purpose,
                  decided,
                }),
                ...(entries !== planned.entries && { entries }),
                ...(aptitudes !== planned.aptitudes && { aptitudes }),
              },
              guessed ? deck.scenario : null,
            )
          }
        >
          {initial ? m.deck.apply : m.deck.save}
        </Button>
      }
    >
      <div class={`training-deck${slot ? ' training-deck--picking' : ''}`}>
        {sources.length > 0 && (
          <Field label={m.deck.load} help={m.deck.loadHelp}>
            {(id) => (
              <Select
                id={id}
                value=""
                onChange={load}
                options={[
                  { value: '', label: m.deck.loadPick },
                  ...sources.map((o) => ({ value: o.value, label: sourceLabel(o, view) })),
                ]}
              />
            )}
          </Field>
        )}
        <Field label={m.deck.scenario}>
          {(id) => (
            <Select
              id={id}
              value={scenario.value}
              onChange={(v) => setDeck((d) => ({ ...d, scenario: v || null }))}
              options={scenario.options}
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
              {deck.parents.map((id, i) =>
                tile({ kind: 'parent', index: i as 0 | 1 }, id, m.deck.slot(i)),
              )}
            </div>
          </div>
        </div>
        <div class="training-deck__group">
          <strong>{m.deck.supports}</strong>
          <div class="training-deck__slots">
            {deck.supports.map((id, i) => tile({ kind: 'support', index: i }, id, m.deck.slot(i)))}
          </div>
        </div>
        <p class="uma-muted">{m.deck.auto}</p>
        <PurposePick
          value={purpose}
          onChange={(p) => {
            setPurpose(p);
            setDecided(p !== null);
          }}
        />
        {auto && <AptitudeField auto={auto} edits={aptitudes} onChange={setAptitudes} />}
        <EntriesField
          trainee={deck.trainee}
          scenario={resolveScenario(deck.scenario, scenarios.value)?.id ?? null}
          aptitudes={auto && { ...auto.values, ...aptitudes }}
          entries={entries}
          onChange={setEntries}
        />
        {slot && (
          <div class="training-deck__picker">
            <strong>{m.deck.pickFor(slotLabel(slot))}</strong>
            <Picker
              // 칸마다 새로 만들어 검색어를 비운다
              key={slotLabel(slot)}
              label={m.deck.pickFor(slotLabel(slot))}
              options={
                slot.kind === 'support'
                  ? // 다른 칸에 넣은 카드는 다시 넣을 수 없다
                    options.supports.filter(
                      (o) => !deck.supports.some((id, i) => id === o.value && i !== slot.index),
                    )
                  : options.cards
              }
              value={null}
              onChange={(v) => set(v)}
              mode="inline"
              autoFocus
            />
            <div class="training-bar">
              <Button size="sm" variant="ghost" onClick={() => set(null)}>
                {m.deck.clear}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSlot(null)}>
                {m.deck.back}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
