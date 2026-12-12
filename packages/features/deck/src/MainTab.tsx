import { useMemo, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { listedSupports } from '@uma/feature-collection/selectors';
import { matchText } from '@uma/core';
import { mainDeckWarnings, type AcquireRoute } from '@uma/domain/deck';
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
  Picker,
  SearchInput,
  Switch,
  toast,
  type PickerOption,
} from '@uma/ui';
import { deckState, save } from './actions.ts';
import { m } from './messages.ts';
import {
  comparePresets,
  obtainableRows,
  type DesignContext,
  type PresetComparison,
} from './model.ts';
import { setSlot } from './store.ts';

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
const RARITY_LABEL = ['R', 'SR', 'SSR'] as const;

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

/**
 * 본육성 덱(DECK-05): 1~5번 보유, 6번 대여. 여기서 얻는 스킬은 인자작 추천에서 낮춘다.
 * 획득 가능 스킬 목록(드로어), 공략 편성 비교·적용(되돌리기), 선택기 유형·등급·보유 필터.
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
  const [skillsOpen, setSkillsOpen] = useState(false);

  const { owned, all } = useMemo(() => {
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
      description: `${RARITY_LABEL[s.rarity - 1]} ${m.types[s.type]}`,
    });
    const own = list.filter((s) => ctx.ownership.hasSupport(s.id)).map(opt);
    return { owned: own, all: filter.ownedOnly ? own : list.map(opt) };
  }, [data, ctx.includeUpcoming, ctx.today, ctx.ownership, filter]);

  const warnings = mainDeckWarnings(state.mainDeck, {
    owned: (id) => ctx.ownership.hasSupport(id),
    characterOf: (id) => data.catalog.support(id)?.characterId ?? null,
    runnerCharacterId: runner?.characterId ?? null,
  }).filter((w) => w.code !== 'empty');
  const rows = useMemo(() => obtainableRows(ctx), [ctx]);
  const presets = useMemo(() => comparePresets(ctx), [ctx]);

  return (
    <div class="deck-stack">
      <div class="deck-row">
        {runner ? (
          <ImageCard
            src={assetUrl('cards', runner.id, 48, ASSET_BASE)}
            alt={runner.display.label}
            title={runner.display.label}
            subtitle={m.main.runner}
            size={48}
          />
        ) : (
          <span class="uma-muted">{m.main.noRunner}</span>
        )}
        <Button size="sm" icon="book" onClick={() => setSkillsOpen(true)}>
          {m.main.obtainable(rows.length)}
        </Button>
        <HelpIcon>{m.main.help}</HelpIcon>
      </div>

      <div class="deck-stack" role="group" aria-label={m.main.filter.title}>
        <ChipGroup label={m.main.filter.type}>
          {TYPES.map((t) => (
            <Chip
              key={t}
              selected={filter.types.has(t)}
              onClick={() => setFilter((f) => ({ ...f, types: toggle(f.types, t) }))}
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
                onClick={() => setFilter((f) => ({ ...f, rarities: toggle(f.rarities, r) }))}
              >
                {RARITY_LABEL[r - 1]}
              </Chip>
            ))}
          </ChipGroup>
          <Switch
            checked={filter.ownedOnly}
            onChange={(ownedOnly) => setFilter((f) => ({ ...f, ownedOnly }))}
            label={m.main.filter.ownedOnly}
          />
          <HelpIcon>{m.main.filter.help}</HelpIcon>
        </div>
      </div>

      <div class="deck-main">
        {state.mainDeck.map((id, i) => (
          <div key={i} class="deck-main__slot">
            <span class="uma-muted">{m.main.slot(i)}</span>
            {id ? (
              <ImageCard
                src={assetUrl('supports', id, 72, ASSET_BASE)}
                alt={data.catalog.support(id)?.display.label ?? id}
                title={data.catalog.support(id)?.display.name}
                subtitle={m.main.slot(i)}
                size={72}
                owned={i === 5 || ctx.ownership.hasSupport(id)}
              />
            ) : null}
            <Picker
              label={m.main.slot(i)}
              placeholder={m.drawer.replacePlaceholder}
              mode="popover"
              limit={30}
              options={i === 5 ? all : owned}
              value={id}
              onChange={(v) => void save((s) => ({ mainDeck: setSlot(s.mainDeck, i, v) }))}
            />
            {id && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void save((s) => ({ mainDeck: setSlot(s.mainDeck, i, null) }))}
              >
                {m.main.clear}
              </Button>
            )}
          </div>
        ))}
      </div>
      {warnings.length > 0 && (
        <ul class="deck-lines" aria-live="polite">
          {warnings.map((w) => (
            <li key={`${w.code}-${w.slot}`} class="deck-line">
              <Badge tone="warn" icon="warning">
                {m.warningText(w)}
              </Badge>
            </li>
          ))}
        </ul>
      )}

      {presets.length > 0 && <Presets ctx={ctx} presets={presets} />}

      <SkillsDrawer open={skillsOpen} onClose={() => setSkillsOpen(false)} ctx={ctx} rows={rows} />
    </div>
  );
}

function routeLabel(ctx: DesignContext, r: AcquireRoute): string {
  const s = r.kind === 'hint' || r.kind === 'event' ? ctx.data.catalog.support(r.source) : null;
  return s ? `${s.display.name} ${m.route[r.kind]}` : m.route[r.kind];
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
  const name = (id: string) => ctx.data.index.byId(id)?.name ?? id;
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
                  <span class="uma-muted deck-clip">
                    {r.routes.map((x) => routeLabel(ctx, x)).join(', ')}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Drawer>
  );
}

/** 공략 본육성 편성 비교·적용(DECK-05). 적용하면 되돌리기 토스트를 한 번 띄운다 */
function Presets({ ctx, presets }: { ctx: DesignContext; presets: readonly PresetComparison[] }) {
  const name = (id: string) => ctx.data.index.byId(id)?.name ?? id;
  const apply = async (p: PresetComparison) => {
    const before = [...deckState.value.value.mainDeck];
    await save({ mainDeck: p.slots });
    toast.success(m.main.presetApplied(p.preset.label), {
      duration: 8000,
      action: {
        label: m.main.undo,
        onClick: () => void save({ mainDeck: before }),
      },
    });
  };
  return (
    <section class="deck-section" aria-labelledby="deck-presets">
      <h3 id="deck-presets" class="deck-h">
        {m.main.presetsTitle}
      </h3>
      <ul class="deck-lines">
        {presets.map((p) => (
          <li key={`${p.guideKey}:${p.preset.id}`} class="deck-stack deck-preset">
            <div class="deck-row">
              <span class="uma-strong">{p.preset.label}</span>
              {p.missing.length > 0 && (
                <Badge tone="warn" icon="warning" title={m.main.missingHelp}>
                  {m.main.missing(p.missing.length)}
                </Badge>
              )}
              <Button size="sm" icon="check" onClick={() => void apply(p)}>
                {m.main.applyPreset}
              </Button>
            </div>
            <div class="deck-row">
              {p.preset.cards.map((id) => (
                <ImageCard
                  key={id}
                  src={assetUrl('supports', id, 48, ASSET_BASE)}
                  alt={ctx.data.catalog.support(id)?.display.label ?? id}
                  size={48}
                  owned={ctx.ownership.hasSupport(id) || id === p.slots[5]}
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
