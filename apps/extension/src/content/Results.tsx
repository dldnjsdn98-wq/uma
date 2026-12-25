import { Button, Chip, Collapsible, EmptyState, ImageCard, Table, type Column } from '@uma/ui';
import {
  INVEN_KIND_COLOR,
  INVEN_KIND_LABEL,
  colorRows,
  type FilterSettings,
  type FriendSummary,
  type Portrait,
  type SummaryRow,
} from '../engine/index.ts';
import { msg } from './messages.ts';
import type { FoundFriend } from './useFriendFilter.ts';

function Person({ p, label }: { p: Portrait; label: string }) {
  const name = p.name ?? msg.unknownName;
  return (
    <ImageCard
      src={p.src ?? undefined}
      alt={`${label} ${name}`}
      title={name}
      subtitle={msg.g1Wins(p.g1Wins)}
      size={48}
    />
  );
}

const stars = (n: number | null) => (n === null ? msg.unknown : String(n));

const detailColumns: Column<SummaryRow>[] = [
  { key: 'name', header: msg.colName },
  {
    key: 'kind',
    header: msg.colKind,
    cell: (r) => (
      <Chip factor={INVEN_KIND_COLOR[r.kind]}>
        {r.category === INVEN_KIND_LABEL[r.kind]
          ? r.category
          : `${INVEN_KIND_LABEL[r.kind]}·${r.category}`}
      </Chip>
    ),
  },
  {
    key: 'main',
    header: msg.colMain,
    numeric: true,
    cell: (r) => stars(r.main),
    sortValue: (r) => r.main ?? -1,
  },
  {
    key: 'total',
    header: msg.colTotal,
    numeric: true,
    cell: (r) => stars(r.total),
    sortValue: (r) => r.total ?? -1,
  },
];

function ResultRow({
  s,
  settings,
  onReveal,
}: {
  s: FriendSummary;
  settings: FilterSettings;
  onReveal: () => void;
}) {
  const r = s.record;
  const name = r.main.name ?? msg.unknownName;
  return (
    <li class="ext-result">
      <div class="ext-result__head">
        <div class="ext-portraits">
          <Person p={r.main} label={msg.mainLabel} />
          <Person p={r.parents[0]} label={msg.parentLabel(1)} />
          <Person p={r.parents[1]} label={msg.parentLabel(2)} />
        </div>
        <Button size="sm" icon="external" onClick={onReveal} aria-label={msg.originLabel(name)}>
          {msg.origin}
        </Button>
      </div>
      <div class="ext-chips">
        <Chip factor="white">{msg.white(s.whiteTypes)}</Chip>
        <Chip>{msg.skills(s.skillTypes)}</Chip>
        <Chip>{msg.whiteStars(s.whiteStars)}</Chip>
        {colorRows(s, settings).map((x) => (
          <Chip key={x.key} factor={INVEN_KIND_COLOR[x.kind]}>{`${x.name} ★${x.stars}`}</Chip>
        ))}
        <span class="ext-date">{r.date ?? msg.unknownDate}</span>
      </div>
      <Collapsible title={msg.details}>
        <Table
          columns={detailColumns}
          rows={s.rows}
          rowKey={(x) => x.key}
          caption={`${name} ${msg.details}`}
        />
      </Collapsible>
    </li>
  );
}

/** 조건에 맞는 친구 목록. limit건까지만 그린다. */
export function Results({
  found,
  settings,
  total,
  limit,
  onMore,
  onReveal,
}: {
  found: readonly FoundFriend[];
  settings: FilterSettings;
  /** 페이지에서 읽은 전체 수 */
  total: number;
  limit: number;
  onMore: () => void;
  onReveal: (node: Element) => void;
}) {
  return (
    <>
      {total === 0 ? (
        <EmptyState icon="users" title={msg.emptyList} />
      ) : found.length === 0 ? (
        <EmptyState icon="filter" title={msg.empty} />
      ) : (
        <ul class="ext-results">
          {found.slice(0, limit).map(({ s, node }) => (
            <ResultRow
              key={s.record.id}
              s={s}
              settings={settings}
              onReveal={() => onReveal(node)}
            />
          ))}
        </ul>
      )}
      {found.length > limit && (
        <Button block onClick={onMore}>
          {msg.showMore}
        </Button>
      )}
    </>
  );
}
