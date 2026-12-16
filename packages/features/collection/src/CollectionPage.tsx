import { useComputed, useSignal } from '@preact/signals';
import type { Ref } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { LimitBreak } from '@uma/schema';
import type { FeaturePageProps } from '@uma/schema';
import { assetUrl } from '@uma/assets';
import type { CardView, CharacterView, SupportView } from '@uma/data';
import { includeUnreleased, krBasis, krDates } from '@uma/feature-shell/selectors';
import { ASSET_BASE, features, navigate, persisted, todayKst } from '@uma/runtime';
import { releaseStatus } from '@uma/domain/kr-release';
import type { ServerDates } from '@uma/schema/data';
import {
  Badge,
  Button,
  Chip,
  ChipGroup,
  Drawer,
  EmptyState,
  ImageCard,
  PageHeader,
  SearchInput,
  Segmented,
  Select,
  Skeleton,
  Stat,
  StatRow,
  Switch,
  toast,
} from '@uma/ui';
import { setCards, setSupport } from './actions.ts';
import { collectionData, collectionDataError, loadCollectionData } from './data.ts';
import { m } from './messages.ts';
import {
  collectionStats,
  levelOf,
  matchSupportFilter,
  SSR,
  supportStatus,
  type LimitBreakFilter,
  type OwnedFilter,
} from './ownership.ts';
import { matchItem } from './search.ts';
import { ownershipStore } from './store.ts';
import { listedCards, listedSupports } from './selectors.ts';
import './collection.css';

const owned = persisted(ownershipStore);

type Tab = 'cards' | 'supports';
type View = 'costume' | 'character';
const SUPPORT_TYPES = ['speed', 'stamina', 'power', 'guts', 'wit', 'friend', 'group'] as const;
type RarityValue = 'ssr' | 'sr' | 'r' | 'all';
const RARITY: Record<RarityValue, number | null> = { ssr: 3, sr: 2, r: 1, all: null };
type LbValue = 'unset' | '0' | '1' | '2' | '3' | '4';
const LB_ITEMS: { value: LbValue; label: string }[] = [
  { value: 'unset', label: m.support.unset },
  ...[0, 1, 2, 3, 4].map((n) => ({ value: String(n) as LbValue, label: m.lbOption(n) })),
];

/** 한국 날짜 없이 예상일이 7일 이상 지난 항목: "출시(추정)" 배지(예상일·근거는 툴팁). 일정 보정 반영 */
function releaseBadge(raw: ServerDates) {
  const dates = krDates(raw);
  if (releaseStatus(dates, todayKst.value) !== 'released-estimated') return undefined;
  return (
    <span class="collection-badge">
      <Badge title={m.release.estimatedTip(dates.krEstimated!, krBasis(raw) === 'user')}>
        {m.release.estimated}
      </Badge>
    </span>
  );
}

/**
 * 긴 격자를 조금씩 그린다(#22): 처음 CHUNK장만 그리고, 끝에 가까워지면 더 그린다.
 * 목록이 바뀌면(필터·검색) 처음부터 다시. IntersectionObserver가 없는 환경(테스트)은 모두 그린다.
 */
const CHUNK = 48;
function useProgressive<T>(
  items: readonly T[],
  resetKey: string,
): { visible: readonly T[]; sentinel: Ref<HTMLDivElement> } {
  const [count, setCount] = useState(CHUNK);
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => setCount(CHUNK), [resetKey]);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) setCount((c) => c + CHUNK);
      },
      { rootMargin: '600px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [count >= items.length]);
  const all = typeof IntersectionObserver === 'undefined';
  return { visible: all ? items : items.slice(0, count), sentinel };
}

function Sentinel({ more, sentinelRef }: { more: boolean; sentinelRef: Ref<HTMLDivElement> }) {
  return more ? <div ref={sentinelRef} class="collection-sentinel" aria-hidden="true" /> : null;
}

/** 서포트 타일 위 표시(#08): 돌파 미입력, 출시(추정). 특기 유형은 부제에 쓴다(카드 그림의 유형 아이콘을 가리지 않게) */
function supportOverlay(
  s: SupportView,
  st: { limitBreak: LimitBreak; assumed: boolean } | undefined,
) {
  const unset = s.rarity === SSR && st && !st.assumed && st.limitBreak === null;
  return (
    <>
      {releaseBadge(s.dates)}
      {unset && (
        <span class="collection-badge collection-badge--bottom">
          <Badge tone="warn" title={m.support.unsetTip}>
            {m.support.unset}
          </Badge>
        </span>
      )}
    </>
  );
}

const fail = (e: unknown) => {
  console.error(e);
  toast.error(m.saveFailed);
};

function useOwnedMaps() {
  return useComputed(() => {
    const s = owned.value.value;
    return {
      cards: new Set(s.ownedCards),
      ssr: new Map<string, LimitBreak>(s.ownedSupports.map((x) => [x.id, x.limitBreak])),
    };
  });
}

// ─── 육성 우마무스메 ───────────────────────────────────

function CardsTab({
  cards,
  characters,
}: {
  cards: CardView[];
  characters: readonly CharacterView[];
}) {
  const maps = useOwnedMaps().value;
  const query = useSignal('');
  const view = useSignal<View>('costume');
  const ownedFilter = useSignal<OwnedFilter>('all');
  const openChar = useSignal<string | null>(null);

  const visibleIds = new Set(cards.map((c) => c.id));
  const passOwned = (isOwned: boolean) =>
    ownedFilter.value === 'all' || (ownedFilter.value === 'owned') === isOwned;
  const shownCards = cards.filter(
    (c) => matchItem(query.value, c) && passOwned(maps.cards.has(c.id)),
  );
  const byId = new Map(cards.map((c) => [c.id, c]));
  const charRows = characters
    .map((ch) => ({ ch, ids: ch.cardIds.filter((id) => visibleIds.has(id)) }))
    .filter((r) => r.ids.length > 0)
    .filter(
      (r) =>
        r.ids.some((id) => matchItem(query.value, byId.get(id)!)) &&
        passOwned(r.ids.some((id) => maps.cards.has(id))),
    );
  const count = view.value === 'costume' ? shownCards.length : charRows.length;
  const resetKey = [view.value, query.value, ownedFilter.value].join('|');
  const cardList = useProgressive(shownCards, resetKey);
  const charList = useProgressive(charRows, resetKey);
  const selectedChar =
    charRows.find((r) => r.ch.id === openChar.value) ??
    (openChar.value
      ? (() => {
          const ch = characters.find((c) => c.id === openChar.value);
          return ch ? { ch, ids: ch.cardIds.filter((id) => visibleIds.has(id)) } : undefined;
        })()
      : undefined);

  const toggleOwned = (f: OwnedFilter) => (ownedFilter.value = ownedFilter.value === f ? 'all' : f);

  return (
    <>
      <div class="collection-toolbar">
        <SearchInput label={m.search} value={query.value} onChange={(v) => (query.value = v)} />
        <Segmented<View>
          label={m.view.label}
          value={view.value}
          onChange={(v) => (view.value = v)}
          items={[
            { value: 'costume', label: m.view.costume },
            { value: 'character', label: m.view.character },
          ]}
        />
        <ChipGroup label={m.filter.label}>
          <Chip selected={ownedFilter.value === 'owned'} onClick={() => toggleOwned('owned')}>
            {m.filter.owned}
          </Chip>
          <Chip selected={ownedFilter.value === 'unowned'} onClick={() => toggleOwned('unowned')}>
            {m.filter.unowned}
          </Chip>
        </ChipGroup>
        <span class="collection-count uma-num" aria-live="polite">
          {m.count(count)}
        </span>
      </div>
      {count === 0 ? (
        <EmptyState icon="search" title={m.empty} />
      ) : view.value === 'costume' ? (
        <div class="collection-grid" data-testid="card-grid">
          {cardList.visible.map((c) => (
            <ImageCard
              key={c.id}
              src={assetUrl('cards', c.id, 112, ASSET_BASE)}
              alt={c.display.label}
              title={c.display.name}
              subtitle={c.display.title}
              size={112}
              ratio={1}
              owned={maps.cards.has(c.id)}
              selected={maps.cards.has(c.id)}
              onClick={() => void setCards([c.id], !maps.cards.has(c.id)).catch(fail)}
              overlay={releaseBadge(c.dates)}
            />
          ))}
          <Sentinel
            more={cardList.visible.length < shownCards.length}
            sentinelRef={cardList.sentinel}
          />
        </div>
      ) : (
        <div class="collection-grid">
          {charList.visible.map(({ ch, ids }) => {
            const n = ids.filter((id) => maps.cards.has(id)).length;
            return (
              <ImageCard
                key={ch.id}
                src={assetUrl('cards', ids[0]!, 112, ASSET_BASE)}
                alt={ch.displayName}
                title={ch.displayName}
                subtitle={m.character.ownedOf(n, ids.length)}
                size={112}
                ratio={1}
                owned={n > 0}
                selected={openChar.value === ch.id}
                onClick={() => (openChar.value = ch.id)}
              />
            );
          })}
          <Sentinel
            more={charList.visible.length < charRows.length}
            sentinelRef={charList.sentinel}
          />
        </div>
      )}
      <Drawer
        docked
        open={!!selectedChar}
        onClose={() => (openChar.value = null)}
        title={selectedChar?.ch.displayName ?? ''}
        footer={
          selectedChar && (
            <div class="collection-actions">
              <Button
                variant="primary"
                icon="check"
                onClick={() => void setCards(selectedChar.ids, true).catch(fail)}
              >
                {m.character.ownAll}
              </Button>
              <Button onClick={() => void setCards(selectedChar.ids, false).catch(fail)}>
                {m.character.clearAll}
              </Button>
            </div>
          )
        }
      >
        {selectedChar && (
          <div class="collection-grid collection-grid--drawer">
            {selectedChar.ids.map((id) => {
              const c = byId.get(id)!;
              return (
                <ImageCard
                  key={id}
                  src={assetUrl('cards', id, 72, ASSET_BASE)}
                  alt={c.display.label}
                  title={c.display.title}
                  size={72}
                  owned={maps.cards.has(id)}
                  selected={maps.cards.has(id)}
                  onClick={() => void setCards([id], !maps.cards.has(id)).catch(fail)}
                />
              );
            })}
          </div>
        )}
      </Drawer>
    </>
  );
}

// ─── 서포트 카드 ───────────────────────────────────────

function SupportsTab({ supports }: { supports: SupportView[] }) {
  const maps = useOwnedMaps().value;
  const table = collectionData.value?.limitBreak ?? [];
  const query = useSignal('');
  const types = useSignal<string[]>([]);
  const rarity = useSignal<RarityValue>('ssr');
  const ownedFilter = useSignal<OwnedFilter>('all');
  const lbFilter = useSignal<LimitBreakFilter>('all');
  const openId = useSignal<string | null>(null);

  const filter = {
    types: types.value,
    rarity: RARITY[rarity.value],
    owned: ownedFilter.value,
    limitBreak: lbFilter.value,
  };
  const shown = supports.filter(
    (s) => matchItem(query.value, s) && matchSupportFilter(s, maps.ssr, filter),
  );
  const supportList = useProgressive(
    shown,
    [query.value, types.value.join(), rarity.value, ownedFilter.value, lbFilter.value].join('|'),
  );
  const open = openId.value ? supports.find((s) => s.id === openId.value) : undefined;
  const openStatus = open ? supportStatus(open, maps.ssr, open.id) : undefined;
  const anyFilter =
    !!query.value ||
    types.value.length > 0 ||
    ownedFilter.value !== 'all' ||
    lbFilter.value !== 'all';

  const toggleType = (t: string) =>
    (types.value = types.value.includes(t)
      ? types.value.filter((x) => x !== t)
      : [...types.value, t]);
  const toggleOwned = (f: OwnedFilter) => (ownedFilter.value = ownedFilter.value === f ? 'all' : f);
  const clear = () => {
    query.value = '';
    types.value = [];
    ownedFilter.value = 'all';
    lbFilter.value = 'all';
  };

  return (
    <>
      <div class="collection-toolbar">
        <SearchInput label={m.search} value={query.value} onChange={(v) => (query.value = v)} />
        <Segmented<RarityValue>
          label={m.filter.rarityLabel}
          value={rarity.value}
          onChange={(v) => (rarity.value = v)}
          items={[
            { value: 'ssr', label: 'SSR' },
            { value: 'sr', label: 'SR' },
            { value: 'r', label: 'R' },
            { value: 'all', label: m.filter.all },
          ]}
        />
        <div class="collection-inline">
          <Select<string>
            label={m.filter.lbLabel}
            value={String(lbFilter.value)}
            onChange={(v) =>
              (lbFilter.value = v === 'all' || v === 'unset' ? v : (Number(v) as LimitBreakFilter))
            }
            options={[
              { value: 'all', label: m.filter.lbAll },
              { value: 'unset', label: m.filter.unset },
              ...[0, 1, 2, 3, 4].map((n) => ({ value: String(n), label: m.filter.lb(n) })),
            ]}
          />
        </div>
      </div>
      <div class="collection-toolbar">
        <div class="collection-chips">
          <ChipGroup label={m.filter.label}>
            {SUPPORT_TYPES.map((t) => (
              <Chip key={t} selected={types.value.includes(t)} onClick={() => toggleType(t)}>
                {m.types[t]}
              </Chip>
            ))}
            <Chip selected={ownedFilter.value === 'owned'} onClick={() => toggleOwned('owned')}>
              {m.filter.owned}
            </Chip>
            <Chip selected={ownedFilter.value === 'unowned'} onClick={() => toggleOwned('unowned')}>
              {m.filter.unowned}
            </Chip>
          </ChipGroup>
        </div>
        <span class="collection-count uma-num" aria-live="polite">
          {m.count(shown.length)}
        </span>
      </div>
      {shown.length === 0 ? (
        <EmptyState
          icon="search"
          title={m.empty}
          action={anyFilter && <Button onClick={clear}>{m.clearFilters}</Button>}
        />
      ) : (
        <div class="collection-grid" data-testid="support-grid">
          {supportList.visible.map((s) => {
            const st = supportStatus(s, maps.ssr, s.id);
            const ssr = s.rarity === SSR;
            return (
              <ImageCard
                key={s.id}
                src={assetUrl('supports', s.id, 112, ASSET_BASE)}
                alt={`${s.display.label} ${m.types[s.type]}`}
                title={s.display.name}
                subtitle={m.supportSubtitle(m.types[s.type]!, s.display.title)}
                size={112}
                ratio={0.75}
                owned={!!st}
                // 보유한 서포트도 육성마처럼 강조 테두리(#08)
                selected={!!st}
                overlay={supportOverlay(s, st)}
                {...(ssr && st ? { limitBreak: st.limitBreak } : {})}
                {...(ssr ? { onClick: () => (openId.value = s.id) } : {})}
              />
            );
          })}
          <Sentinel
            more={supportList.visible.length < shown.length}
            sentinelRef={supportList.sentinel}
          />
        </div>
      )}
      <Drawer
        docked
        open={!!open}
        onClose={() => (openId.value = null)}
        title={open?.display.name ?? ''}
        titleExtra={open && <Badge>{m.types[open.type]}</Badge>}
      >
        {open && (
          <div class="collection-detail">
            <ImageCard
              src={assetUrl('supports', open.id, 112, ASSET_BASE)}
              alt={open.display.label}
              subtitle={open.display.title}
              size={112}
              ratio={0.75}
              owned={!!openStatus}
              {...(openStatus ? { limitBreak: openStatus.limitBreak } : {})}
            />
            <Switch
              label={m.support.owned}
              checked={!!openStatus}
              onChange={(v) => void setSupport(open.id, v).catch(fail)}
            />
            <div class="collection-field">
              <span>{m.support.limitBreak}</span>
              <Segmented<LbValue>
                label={m.support.limitBreak}
                value={
                  openStatus?.limitBreak == null
                    ? 'unset'
                    : (String(openStatus.limitBreak) as LbValue)
                }
                onChange={(v) =>
                  void setSupport(
                    open.id,
                    true,
                    v === 'unset' ? null : (Number(v) as LimitBreak),
                  ).catch(fail)
                }
                items={LB_ITEMS}
              />
            </div>
            {openStatus && (
              <StatRow>
                <Stat
                  label={m.support.level}
                  value={levelOf(open.rarity, openStatus.limitBreak, table) ?? '-'}
                  unit="Lv"
                  {...(openStatus.limitBreak === null ? { help: m.support.levelUnsetHelp } : {})}
                />
              </StatRow>
            )}
          </div>
        )}
      </Drawer>
    </>
  );
}

// ─── 화면 ──────────────────────────────────────────────

export default function CollectionPage({ subpath }: FeaturePageProps) {
  const tab: Tab = subpath === 'supports' ? 'supports' : 'cards';
  const data = collectionData.value;
  const error = collectionDataError.value;
  if (!data && !error) void loadCollectionData().catch(() => undefined);

  const includeUpcoming = includeUnreleased.value;
  const today = todayKst.value;
  // 출시·출시(추정) + 보유한 카드는 '미출시 포함'과 관계없이 항상 보인다(DOM-08)
  const cards = data ? listedCards(data.catalog, { includeUpcoming, today }) : [];
  const supports = data ? listedSupports(data.catalog, { includeUpcoming, today }) : [];
  const stats = collectionStats(owned.value.value, {
    cards: cards.length,
    ssr: supports.filter((s) => s.rarity === SSR).length,
  });
  // 기능 id가 아니라 이동할 경로로 찾는다(가져오기 기능 id는 'imports')
  const canImport = features.value.some((f) => f.route === '/import');

  return (
    <>
      <PageHeader
        title={m.title}
        actions={
          canImport && (
            <Button icon="import" onClick={() => navigate('/import')}>
              {m.import}
            </Button>
          )
        }
      />
      <StatRow>
        <Stat
          label={m.stats.cards}
          value={stats.cardsOwned}
          unit={m.stats.unit(stats.cardsTotal)}
          help={m.stats.cardsHelp}
        />
        <Stat label={m.stats.ssr} value={stats.ssrOwned} unit={m.stats.unit(stats.ssrTotal)} />
        <Stat label={m.stats.full} value={stats.ssrFull} accent />
        <Stat label={m.stats.unset} value={stats.ssrUnset} />
      </StatRow>
      <div class="collection-tabs">
        <Segmented<Tab>
          label={m.tabs.label}
          value={tab}
          onChange={(t) => navigate(`/collection/${t}`, { replace: true })}
          items={[
            { value: 'cards', label: m.tabs.cards },
            { value: 'supports', label: m.tabs.supports },
          ]}
        />
      </div>
      {error && !data ? (
        <EmptyState
          icon="warning"
          title={m.loadFailed}
          action={
            <Button onClick={() => void loadCollectionData().catch(() => undefined)}>
              {m.retry}
            </Button>
          }
        />
      ) : !data || !owned.loaded.value ? (
        <div class="collection-grid">
          {Array.from({ length: 12 }, (_, i) => (
            <Skeleton key={i} height={112} width={112} />
          ))}
        </div>
      ) : tab === 'cards' ? (
        <CardsTab cards={cards} characters={data.catalog.characters} />
      ) : (
        <SupportsTab supports={supports} />
      )}
    </>
  );
}
