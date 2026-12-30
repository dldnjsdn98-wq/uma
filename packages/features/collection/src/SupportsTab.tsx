/** 보유 화면의 서포트 카드 탭: 필터, 격자, 보유·돌파를 바꾸는 드로어 */
import { useSignal } from '@preact/signals';
import { useMemo } from 'preact/hooks';
import type { LimitBreak } from '@uma/schema';
import { assetUrl } from '@uma/assets';
import type { SupportView } from '@uma/data';
import { ASSET_BASE } from '@uma/runtime';
import {
  Badge,
  Button,
  Chip,
  ChipGroup,
  Drawer,
  EmptyState,
  ImageCard,
  SearchInput,
  Segmented,
  Select,
  Stat,
  Switch,
} from '@uma/ui';
import { isAssumedOwned } from './assumed.ts';
import { collectionData } from './data.ts';
import { m } from './messages.ts';
import { saveSupport } from './owned-state.ts';
import {
  levelOf,
  LIMIT_BREAKS,
  matchSupportFilter,
  SSR,
  supportStatus,
  type LimitBreakFilter,
  type OwnedFilter,
  type SupportStatus,
} from './ownership.ts';
import { Sentinel, useProgressive } from './progressive.tsx';
import { releaseBadge, releaseNote } from './release-badge.tsx';
import { matchItem } from './search.ts';
import { ownership } from './selectors.ts';

const SUPPORT_TYPES = ['speed', 'stamina', 'power', 'guts', 'wit', 'friend', 'group'] as const;
type RarityValue = 'ssr' | 'sr' | 'r' | 'all';
const RARITY: Record<RarityValue, number | null> = { ssr: 3, sr: 2, r: 1, all: null };
type LbValue = 'unset' | '0' | '1' | '2' | '3' | '4';
const LB_ITEMS: { value: LbValue; label: string }[] = [
  { value: 'unset', label: m.support.unset },
  ...LIMIT_BREAKS.map((n) => ({ value: String(n) as LbValue, label: m.lbOption(n) })),
];

/** 필터 상태와 바꾸는 동작 */
function useSupportFilters() {
  const query = useSignal('');
  const types = useSignal<string[]>([]);
  const rarity = useSignal<RarityValue>('ssr');
  const owned = useSignal<OwnedFilter>('all');
  const limitBreak = useSignal<LimitBreakFilter>('all');
  return {
    query,
    types,
    rarity,
    owned,
    limitBreak,
    toggleType: (t: string) =>
      (types.value = types.value.includes(t)
        ? types.value.filter((x) => x !== t)
        : [...types.value, t]),
    toggleOwned: (f: OwnedFilter) => (owned.value = owned.value === f ? 'all' : f),
    /** 등급은 그대로 두고 나머지를 비운다 */
    clear: () => {
      query.value = '';
      types.value = [];
      owned.value = 'all';
      limitBreak.value = 'all';
    },
  };
}
type SupportFilters = ReturnType<typeof useSupportFilters>;

export function SupportsTab({ supports }: { supports: SupportView[] }) {
  const lbById = ownership.all().ssr;
  const statusOf = (s: SupportView) => supportStatus(s, lbById, isAssumedOwned(s));
  const filters = useSupportFilters();
  const openId = useSignal<string | null>(null);

  const query = filters.query.value;
  const types = filters.types.value;
  const rarity = filters.rarity.value;
  const owned = filters.owned.value;
  const limitBreak = filters.limitBreak.value;
  // 서랍을 여닫거나 목록을 더 그릴 때는 다시 거르지 않는다. 날짜·일정 보정으로 보유로 치는 R·SR이 달라지면
  // lbById가 새 객체가 된다(selectors의 assumedKey)
  const shown = useMemo(() => {
    const filter = { types, rarity: RARITY[rarity], owned, limitBreak };
    return supports.filter(
      (s) => matchItem(query, s) && matchSupportFilter(s, statusOf(s), filter),
    );
  }, [supports, lbById, query, types, rarity, owned, limitBreak]);
  const list = useProgressive(shown, [query, types.join(), rarity, owned, limitBreak].join('|'));
  const open = openId.value ? supports.find((s) => s.id === openId.value) : undefined;
  const anyFilter = !!query || types.length > 0 || owned !== 'all' || limitBreak !== 'all';

  return (
    <>
      <SupportToolbar filters={filters} count={shown.length} />
      {shown.length === 0 ? (
        <EmptyState
          icon="search"
          title={m.empty}
          action={anyFilter && <Button onClick={filters.clear}>{m.clearFilters}</Button>}
        />
      ) : (
        <div class="uma-image-grid" data-testid="support-grid">
          {list.visible.map((s) => (
            <SupportTile
              key={s.id}
              support={s}
              status={statusOf(s)}
              onOpen={() => (openId.value = s.id)}
            />
          ))}
          <Sentinel list={list} />
        </div>
      )}
      {open && (
        <SupportDrawer
          support={open}
          status={statusOf(open)}
          onClose={() => (openId.value = null)}
        />
      )}
    </>
  );
}

function SupportToolbar({ filters, count }: { filters: SupportFilters; count: number }) {
  const { query, types, rarity, owned, limitBreak, toggleType, toggleOwned } = filters;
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
            value={String(limitBreak.value)}
            onChange={(v) =>
              (limitBreak.value =
                v === 'all' || v === 'unset' ? v : (Number(v) as LimitBreakFilter))
            }
            options={[
              { value: 'all', label: m.filter.lbAll },
              { value: 'unset', label: m.filter.unset },
              ...LIMIT_BREAKS.map((n) => ({ value: String(n), label: m.filter.lb(n) })),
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
            <Chip selected={owned.value === 'owned'} onClick={() => toggleOwned('owned')}>
              {m.filter.owned}
            </Chip>
            <Chip selected={owned.value === 'unowned'} onClick={() => toggleOwned('unowned')}>
              {m.filter.unowned}
            </Chip>
          </ChipGroup>
        </div>
        <span class="collection-count uma-num" aria-live="polite">
          {m.count(count)}
        </span>
      </div>
    </>
  );
}

function SupportTile({
  support: s,
  status,
  onOpen,
}: {
  support: SupportView;
  status: SupportStatus | undefined;
  onOpen: () => void;
}) {
  const ssr = s.rarity === SSR;
  return (
    <ImageCard
      src={assetUrl('supports', s.id, 112, ASSET_BASE)}
      alt={`${s.display.label} ${m.types[s.type]}`}
      title={s.display.name}
      subtitle={m.supportSubtitle(m.types[s.type]!, s.display.title)}
      size={112}
      ratio={0.75}
      owned={!!status}
      // 보유한 서포트도 육성마처럼 강조 테두리(#08)
      selected={!!status}
      overlay={supportOverlay(s, status)}
      {...(ssr && status ? { limitBreak: status.limitBreak } : {})}
      {...(ssr ? { onClick: onOpen } : {})}
    />
  );
}

/** 서포트 타일 위 표시(#08): 돌파 미입력, 출시일. 특기 유형은 부제에 쓴다(카드 그림의 유형 아이콘을 가리지 않게) */
function supportOverlay(s: SupportView, st: SupportStatus | undefined) {
  const unset = s.rarity === SSR && st && !st.assumed && st.limitBreak === null;
  return (
    <>
      {releaseBadge(s.dates, !!st && !st.assumed)}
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

function SupportDrawer({
  support,
  status,
  onClose,
}: {
  support: SupportView;
  status: SupportStatus | undefined;
  onClose: () => void;
}) {
  const table = collectionData.value?.limitBreak ?? [];
  const note = releaseNote(support.dates);
  return (
    <Drawer
      docked
      open
      onClose={onClose}
      title={support.display.name}
      titleExtra={<Badge>{m.types[support.type]}</Badge>}
    >
      <div class="collection-detail">
        <div class="collection-detail__head">
          <ImageCard
            src={assetUrl('supports', support.id, 112, ASSET_BASE)}
            alt={support.display.label}
            size={112}
            ratio={0.75}
            owned={!!status}
            {...(status ? { limitBreak: status.limitBreak } : {})}
          />
          <div class="collection-detail__info">
            <span>{support.display.title}</span>
            {note && <span class="uma-muted">{note}</span>}
            {status && (
              <Stat
                label={m.support.level}
                value={levelOf(support.rarity, status.limitBreak, table) ?? '-'}
                unit="Lv"
                {...(status.limitBreak === null ? { help: m.support.levelUnsetHelp } : {})}
              />
            )}
          </div>
        </div>
        <Switch
          label={m.support.owned}
          checked={!!status}
          onChange={(v) => saveSupport(support.id, v)}
        />
        <div class="collection-field">
          <span>{m.support.limitBreak}</span>
          <Segmented<LbValue>
            label={m.support.limitBreak}
            value={status?.limitBreak == null ? 'unset' : (String(status.limitBreak) as LbValue)}
            onChange={(v) =>
              saveSupport(support.id, true, v === 'unset' ? null : (Number(v) as LimitBreak))
            }
            items={LB_ITEMS}
          />
        </div>
      </div>
    </Drawer>
  );
}
