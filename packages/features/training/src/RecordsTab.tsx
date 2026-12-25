import {
  Badge,
  Button,
  Chip,
  ChipGroup,
  Dialog,
  EmptyState,
  IconButton,
  Table,
  type Column,
} from '@uma/ui';
import { useState } from 'preact/hooks';
import { names } from './data.ts';
import { m } from './messages.ts';
import { recordDate, sameDeck, statTotal, turnLabel } from './model.ts';
import { LinkRaisingDialog } from './LinkRaising.tsx';
import { activeId, canLinkRaising, openSession, records, removeSession } from './state.ts';

/** 기록 탭: 저장된 육성 목록(열기·삭제·같은 덱만) */
export function RecordsTab() {
  const [same, setSame] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [linking, setLinking] = useState<string | null>(null);
  const linked = records.value.find((r) => r.id === linking);
  const current = records.value.find((r) => r.id === activeId.value);
  const list =
    same && current
      ? records.value.filter((r) => sameDeck(r.summary, current.summary))
      : records.value;
  type R = (typeof list)[number];
  const columns: Column<R>[] = [
    {
      key: 'date',
      phone: { under: 'trainee' },
      header: m.records.date,
      sortValue: (r) => r.createdAt,
      cell: (r) => recordDate(r.createdAt),
    },
    {
      key: 'trainee',
      header: m.records.trainee,
      cell: (r) => (
        <span class="training-cell training-record">
          {r.summary.trainee ? (names.card(r.summary.trainee) ?? m.unknownCard) : '—'}
          {r.id === activeId.value && <Badge tone="accent">{m.records.current}</Badge>}
          {r.summary.ended && <Badge tone="neutral">{m.records.ended}</Badge>}
          <span class="uma-muted training-record__turn">
            {turnLabel(r.summary.lastTurn) ?? '—'}
          </span>
        </span>
      ),
    },
    {
      key: 'turn',
      // 폰과 넓은 창 사이에서는 육성마 칸 안에 보인다(training-record__turn)
      narrow: 'hide',
      phone: { under: 'trainee' },
      header: m.records.turn,
      cell: (r) => turnLabel(r.summary.lastTurn) ?? '—',
      sortValue: (r) => r.summary.lastTurn ?? 0,
    },
    {
      key: 'total',
      phone: 'hide',
      header: m.records.total,
      numeric: true,
      sortValue: (r) => statTotal(r.summary.stats) ?? 0,
      cell: (r) => statTotal(r.summary.stats) ?? '—',
    },
    {
      key: 'hints',
      phone: 'hide',
      header: m.records.hints,
      numeric: true,
      sortValue: (r) => r.summary.hints,
      cell: (r) => r.summary.hints,
    },
    {
      key: 'act',
      header: <span class="uma-visually-hidden">{m.records.act}</span>,
      cell: (r) => (
        <span class="training-row-actions">
          {canLinkRaising() && (
            <IconButton
              icon="factor"
              size="sm"
              label={m.raising.open}
              onClick={() => setLinking(r.id)}
            />
          )}
          <IconButton
            icon="trash"
            size="sm"
            label={m.records.remove}
            onClick={() => setRemoving(r.id)}
          />
        </span>
      ),
    },
  ];
  if (!records.value.length) return <EmptyState icon="archive" title={m.records.empty} />;
  return (
    <div class="training-stack">
      {current && (
        <ChipGroup label={m.records.sameDeck}>
          <Chip selected={same} onClick={() => setSame(!same)}>
            {m.records.sameDeck}
          </Chip>
        </ChipGroup>
      )}
      <Table
        columns={columns}
        rows={list}
        rowKey={(r) => r.id}
        caption={m.tabs.records}
        selectedKey={activeId.value}
        onRowClick={(r) => void openSession(r.id)}
      />
      {linked && (
        <LinkRaisingDialog
          recordId={linked.id}
          trainee={linked.summary.trainee}
          onClose={() => setLinking(null)}
        />
      )}
      <Dialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={m.records.removeConfirm}
        size="sm"
        footer={
          <Button
            variant="danger"
            onClick={() => {
              if (removing) void removeSession(removing);
              setRemoving(null);
            }}
          >
            {m.records.remove}
          </Button>
        }
      />
    </div>
  );
}
