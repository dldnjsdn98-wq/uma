import { useMemo, useRef, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import type { CardView } from '@uma/data';
import { listedSupports } from '@uma/feature-collection/selectors';
import { matchText } from '@uma/core';
import { mainDeckWarnings } from '@uma/domain/deck';
import { ASSET_BASE } from '@uma/runtime';
import type { SupportType } from '@uma/schema/data';
import {
  Badge,
  Button,
  Chip,
  ChipGroup,
  Drawer,
  EmptyState,
  HelpIcon,
  ImageCard,
  Notice,
  PageHeader,
  Picker,
  SearchInput,
  SlotTray,
  Switch,
  toast,
  type PickerOption,
} from '@uma/ui';
import { deckState, save } from './actions.ts';
import { rarityLabel, routesText, skillName, supportLabel } from './labels.ts';
import { m } from './messages.ts';
import {
  comparePresets,
  obtainableRows,
  type DesignContext,
  type PresetComparison,
} from './model.ts';
import { MainSkillBonus } from './SkillBonus.tsx';
import { RENTAL_SLOT, setSlot } from './store.ts';
import { deckTab } from './view.ts';

const TYPES: readonly SupportType[] = [
  'speed',
  'stamina',
  'power',
  'guts',
  'wit',
  'friend',
  'group',
];
const RARITIES = [3, 2, 1] as const;

/** 선택기 필터(DECK-05): 유형·등급(비면 전체), 대여 칸도 보유만 */
interface PickFilter {
  types: ReadonlySet<SupportType>;
  rarities: ReadonlySet<number>;
  ownedOnly: boolean;
}
const toggle = <T,>(set: ReadonlySet<T>, v: T): Set<T> => {
  const next = new Set(set);
  if (next.has(v)) next.delete(v);
  else next.add(v);
  return next;
};

/** 칸 선택기에 나올 카드: 1~5번은 보유만, 대여 칸은 전체(보유만 보기를 켜면 보유만) */
function useSlotOptions(ctx: DesignContext, filter: PickFilter) {
  const { data } = ctx;
  return useMemo(() => {
    const list = listedSupports(data.catalog, {
      includeUpcoming: ctx.includeUpcoming,
      today: ctx.today,
    }).filter(
      (s) =>
        (!filter.types.size || filter.types.has(s.type)) &&
        (!filter.rarities.size || filter.rarities.has(s.rarity)),
    );
    const opt = (s: (typeof list)[number]): PickerOption => ({
      value: s.id,
      label: s.display.label,
      keywords: [s.nameJa, s.id, m.types[s.type]],
      description: `${rarityLabel(s.rarity)} ${m.types[s.type]}`,
    });
    const own = list.filter((s) => ctx.ownership.hasSupport(s.id)).map(opt);
    return { owned: own, all: filter.ownedOnly ? own : list.map(opt) };
    // ownership은 늘 같은 객체라 의존이 되지 않는다. 보유·날짜·일정 보정이 바뀌면 ctx가 새로 만들어진다(D234)
  }, [ctx, filter]);
}

/** 선택기 필터: 유형·등급·보유 */
function FilterBar({
  filter,
  onChange,
}: {
  filter: PickFilter;
  onChange: (update: (f: PickFilter) => PickFilter) => void;
}) {
  return (
    <div class="deck-stack" role="group" aria-label={m.main.filter.title}>
      <ChipGroup label={m.main.filter.type}>
        {TYPES.map((t) => (
          <Chip
            key={t}
            selected={filter.types.has(t)}
            onClick={() => onChange((f) => ({ ...f, types: toggle(f.types, t) }))}
          >
            {m.types[t]}
          </Chip>
        ))}
      </ChipGroup>
      <div class="deck-row">
        <ChipGroup label={m.main.filter.rarity}>
          {RARITIES.map((r) => (
            <Chip
              key={r}
              selected={filter.rarities.has(r)}
              onClick={() => onChange((f) => ({ ...f, rarities: toggle(f.rarities, r) }))}
            >
              {rarityLabel(r)}
            </Chip>
          ))}
        </ChipGroup>
        <Switch
          checked={filter.ownedOnly}
          onChange={(ownedOnly) => onChange((f) => ({ ...f, ownedOnly }))}
          label={m.main.filter.ownedOnly}
        />
        <HelpIcon>{m.main.filter.help}</HelpIcon>
      </div>
    </div>
  );
}

/** 고른 칸의 카드 바꾸기 */
function SlotEditor({
  ctx,
  filter,
  slot: i,
  onFilter,
}: {
  ctx: DesignContext;
  filter: PickFilter;
  slot: number;
  onFilter: (update: (f: PickFilter) => PickFilter) => void;
}) {
  const { data, state } = ctx;
  const { owned, all } = useSlotOptions(ctx, filter);
  const id = state.mainDeck[i] ?? null;
  return (
    <section class="deck-stack" aria-labelledby="deck-main-slot">
      <h2 id="deck-main-slot" class="uma-section-title deck-h">
        {m.main.slotTitle(i)}
      </h2>
      {id && (
        <div class="deck-line">
          <ImageCard
            src={assetUrl('supports', id, 48, ASSET_BASE)}
            alt=""
            size={48}
            ratio={0.75}
            owned={i === RENTAL_SLOT || ctx.ownership.hasSupport(id)}
          />
          <span class="uma-strong">{supportLabel(data, id)}</span>
          <span class="deck-line__end">
            <Button
              size="sm"
              onClick={() => void save((s) => ({ mainDeck: setSlot(s.mainDeck, i, null) }))}
            >
              {m.main.clear}
            </Button>
          </span>
        </div>
      )}
      <Picker
        key={i}
        label={m.main.slot(i)}
        placeholder={m.drawer.replacePlaceholder}
        mode="popover"
        limit={30}
        options={i === RENTAL_SLOT ? all : owned}
        value={id}
        onChange={(v) => void save((s) => ({ mainDeck: setSlot(s.mainDeck, i, v) }))}
      />
      <FilterBar filter={filter} onChange={onFilter} />
    </section>
  );
}

/** 가진 스킬의 수만큼 강해지는 카드. 없으면 자리도 없다 */
function BonusPanel({ ctx }: { ctx: DesignContext }) {
  const ids = ctx.state.mainDeck.filter((id) => id !== null && ctx.data.skillBonus.has(id));
  if (!ids.length) return null;
  return (
    <section class="deck-section" aria-labelledby="deck-bonus">
      <h2 id="deck-bonus" class="uma-section-title deck-h">
        {m.skillBonus.title}
      </h2>
      <ul class="deck-lines">
        {ids.map((id) => (
          <li key={id} class="deck-bonus-line">
            <span class="uma-strong">{supportLabel(ctx.data, id!)}</span>
            <MainSkillBonus ctx={ctx} cardId={id!} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 규칙에 어긋난 칸(빈칸은 알리지 않는다) */
function Warnings({ ctx, runner }: { ctx: DesignContext; runner: CardView | undefined }) {
  const warnings = mainDeckWarnings(ctx.state.mainDeck, {
    owned: (id) => ctx.ownership.hasSupport(id),
    characterOf: (id) => ctx.data.catalog.support(id)?.characterId ?? null,
    runnerCharacterId: runner?.characterId ?? null,
  }).filter((w) => w.code !== 'empty');
  if (warnings.length === 0) return null;
  return (
    <ul class="deck-lines deck-notices" aria-live="polite">
      {warnings.map((w) => (
        <li key={`${w.code}-${w.slot}`}>
          <Notice tone="warn">{m.warningText(w)}</Notice>
        </li>
      ))}
    </ul>
  );
}

/**
 * 본육성 덱(DECK-05): 1~5번 보유, 6번 대여. 여기서 얻는 스킬은 인자작 추천에서 뺀다.
 * 칸을 고르면 그 칸의 카드를 아래에서 바꾼다. 얻는 스킬 목록(드로어), 공략 편성 비교·적용(되돌리기).
 */
export function MainTab({ ctx }: { ctx: DesignContext }) {
  const { data, state, profile } = ctx;
  const runnerId = profile.goal.runnerCardId;
  const runner = runnerId ? data.catalog.card(runnerId) : undefined;
  const [filter, setFilter] = useState<PickFilter>({
    types: new Set(),
    rarities: new Set(),
    ownedOnly: false,
  });
  // 처음에는 채울 칸을 고른다
  const [slot, setSlotIndex] = useState(() => Math.max(0, state.mainDeck.indexOf(null)));
  const editor = useRef<HTMLDivElement>(null);
  /** 폰에서는 바꾸는 자리가 칸 아래로 밀려 있어 보이게 옮긴다 */
  const pick = (i: number) => {
    setSlotIndex(i);
    editor.current?.scrollIntoView?.({ block: 'nearest' });
  };
  const [skillsOpen, setSkillsOpen] = useState(false);
  const rows = useMemo(() => obtainableRows(ctx), [ctx]);
  const core = rows.filter(
    ({ valuation: v }) => v?.suitable && (v.grade === 'required' || v.grade === 'core'),
  ).length;
  const presets = useMemo(() => comparePresets(ctx), [ctx]);
  const filled = state.mainDeck.some(Boolean);

  return (
    <div class="deck-page">
      <div class="deck-main">
        <PageHeader
          kind="sentence"
          title={!filled ? m.main.empty : core ? m.main.headline(core) : m.main.headlineNone}
          extra={<HelpIcon label={m.main.tray}>{m.main.help}</HelpIcon>}
        />
        <SlotTray
          label={m.main.tray}
          slots={state.mainDeck.map((id, i) => {
            const support = id ? data.catalog.support(id) : undefined;
            if (!support) return null;
            const unowned = i !== RENTAL_SLOT && !ctx.ownership.hasSupport(support.id);
            return {
              name: support.display.name,
              image: assetUrl('supports', support.id, 112, ASSET_BASE),
              note: m.types[support.type],
              ...(i === RENTAL_SLOT
                ? { badge: m.slot.rental }
                : unowned && { badge: m.slot.unowned }),
            };
          })}
          onSelect={pick}
        />
        <Warnings ctx={ctx} runner={runner} />
        {filled ? (
          <Button variant="primary" size="lg" block onClick={() => (deckTab.value = 'factor')}>
            {m.main.next}
          </Button>
        ) : (
          presets[0] && (
            <Button variant="primary" size="lg" block onClick={() => void applyPreset(presets[0]!)}>
              {m.main.fill}
            </Button>
          )
        )}
        <div ref={editor}>
          <SlotEditor ctx={ctx} filter={filter} slot={slot} onFilter={setFilter} />
        </div>
      </div>
      <div class="deck-side">
        <div class="deck-section">
          {runner ? (
            <div class="deck-line">
              <ImageCard
                src={assetUrl('cards', runner.id, 48, ASSET_BASE)}
                alt={runner.display.label}
                size={48}
              />
              <span class="uma-strong">{runner.display.label}</span>
              <span class="deck-line__end uma-muted">{m.main.runner}</span>
            </div>
          ) : (
            <p class="deck-bonus uma-muted">{m.main.noRunner}</p>
          )}
          <Button icon="book" onClick={() => setSkillsOpen(true)}>
            {m.main.obtainable(rows.length)}
          </Button>
        </div>
        <BonusPanel ctx={ctx} />
        {presets.length > 0 && <Presets ctx={ctx} presets={presets} />}
      </div>
      <SkillsDrawer open={skillsOpen} onClose={() => setSkillsOpen(false)} ctx={ctx} rows={rows} />
    </div>
  );
}

/** 획득 가능 스킬 목록(DECK-05): 최종 주자 본체 + 본육성 덱 */
function SkillsDrawer({
  open,
  onClose,
  ctx,
  rows,
}: {
  open: boolean;
  onClose: () => void;
  ctx: DesignContext;
  rows: ReturnType<typeof obtainableRows>;
}) {
  const [query, setQuery] = useState('');
  const name = (id: string) => skillName(ctx.data, id);
  const shown = query ? rows.filter((r) => matchText(query, [name(r.skillId), r.skillId])) : rows;
  return (
    <Drawer open={open} onClose={onClose} title={m.main.skillsTitle(rows.length)}>
      <div class="deck-stack">
        <SearchInput
          value={query}
          onChange={setQuery}
          label={m.compare.search}
          placeholder={m.compare.search}
        />
        {shown.length === 0 ? (
          <EmptyState title={m.compare.empty} />
        ) : (
          <ul class="deck-lines">
            {shown.map((r) => {
              const v = r.valuation;
              return (
                <li key={r.skillId} class="deck-line">
                  <span class={v?.suitable ? 'uma-strong' : 'uma-muted'}>{name(r.skillId)}</span>
                  {v && !v.suitable && <Badge>{m.main.unsuitable}</Badge>}
                  {v?.suitable && v.grade !== 'none' && (
                    <Badge tone={v.grade === 'required' ? 'accent' : 'neutral'}>
                      {m.grades[v.grade]}
                    </Badge>
                  )}
                  <span class="uma-muted deck-clip">{routesText(ctx.data, r.routes)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Drawer>
  );
}

/** 공략 편성을 본육성 덱에 넣고 되돌리기를 띄운다 */
async function applyPreset(p: PresetComparison) {
  const before = [...deckState.value.value.mainDeck];
  if (!(await save({ mainDeck: p.slots }))) return;
  toast.success(m.main.presetApplied(p.preset.label), {
    duration: 8000,
    action: { label: m.main.undo, onClick: () => void save({ mainDeck: before }) },
  });
}

/** 공략 본육성 편성 비교·적용(DECK-05). 적용하면 되돌리기 토스트를 한 번 띄운다 */
function Presets({ ctx, presets }: { ctx: DesignContext; presets: readonly PresetComparison[] }) {
  const name = (id: string) => skillName(ctx.data, id);
  return (
    <section class="deck-section" aria-labelledby="deck-presets">
      <h2 id="deck-presets" class="uma-section-title deck-h">
        {m.main.presetsTitle}
      </h2>
      {presets.some((p) => p.missing.length > 0) && <p class="uma-muted">{m.main.missingHelp}</p>}
      <ul class="deck-lines">
        {presets.map((p) => (
          <li key={`${p.guideKey}:${p.preset.id}`} class="deck-stack deck-preset">
            <div class="deck-row">
              <span class="uma-strong">{p.preset.label}</span>
              {p.missing.length > 0 && (
                <Badge tone="warn" icon="warning">
                  {m.main.missing(p.missing.length)}
                </Badge>
              )}
              <Button size="sm" icon="check" onClick={() => void applyPreset(p)}>
                {m.main.applyPreset}
              </Button>
            </div>
            <div class="deck-row">
              {p.preset.cards.map((id) => (
                <ImageCard
                  key={id}
                  src={assetUrl('supports', id, 48, ASSET_BASE)}
                  alt={supportLabel(ctx.data, id)}
                  size={48}
                  ratio={0.75}
                  owned={ctx.ownership.hasSupport(id) || id === p.slots[RENTAL_SLOT]}
                />
              ))}
            </div>
            <div class="deck-chips" aria-label={m.main.gained}>
              {p.delta.gained.map((id) => (
                <Chip key={id} factor="white" icon="plus">
                  {name(id)}
                </Chip>
              ))}
              {p.delta.gainedTotal > p.delta.gained.length && (
                <span class="uma-muted">+{p.delta.gainedTotal - p.delta.gained.length}</span>
              )}
            </div>
            <div class="deck-chips" aria-label={m.main.lost}>
              {p.delta.lost.map((id) => (
                <Chip key={id} icon="minus">
                  {name(id)}
                </Chip>
              ))}
              {p.delta.lostTotal > p.delta.lost.length && (
                <span class="uma-muted">+{p.delta.lostTotal - p.delta.lost.length}</span>
              )}
            </div>
            {p.delta.gainedTotal === 0 && p.delta.lostTotal === 0 && (
              <span class="uma-muted">{m.main.noDelta}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
