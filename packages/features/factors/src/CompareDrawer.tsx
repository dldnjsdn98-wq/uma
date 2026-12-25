import { compareIndividuals, type CompareRow } from '@uma/domain/factors';
import { Drawer, Table, type Column } from '@uma/ui';
import { m } from './messages.ts';
import type { ScoredIndividual } from './model.ts';
import { StarCell } from './view.tsx';

/** 나란히 비교(FAC-09): 인자 × 개체, 모두 공통 → 일부 공통 → 단독 */
export function CompareDrawer({
  open,
  rows,
  onClose,
}: {
  open: boolean;
  rows: readonly ScoredIndividual[];
  onClose: () => void;
}) {
  const table = open ? compareIndividuals(rows.map((r) => r.evaluation)) : [];
  const columns: Column<CompareRow>[] = [
    {
      key: 'name',
      header: m.factors.title,
      cell: (r) => (
        <span>
          <span class="uma-muted factors-group">{m.compareGroups[r.group]}</span> {r.name}
        </span>
      ),
    },
    ...rows.map((s): Column<CompareRow> => ({
      key: s.individual.id,
      header: `${s.individual.name}${s.score ? ` (${m.score(s.score.score)})` : ''}`,
      cell: (r) => {
        const v = r.values[s.individual.id];
        if (!v) return <span class="uma-muted">—</span>;
        return <StarCell stars={v.stars} status={v.status} />;
      },
    })),
  ];
  return (
    <Drawer open={open} onClose={onClose} title={m.compareTitle(rows.length)} docked>
      <p class="uma-muted factors-legend">{m.compareLegend}</p>
      <Table
        columns={columns}
        rows={table}
        rowKey={(r) => r.name}
        caption={m.compare}
        maxHeight="70vh"
        virtual
      />
    </Drawer>
  );
}
