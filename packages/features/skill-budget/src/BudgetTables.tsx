/** 추천 구입 표와 전체 후보 표 */
import { Badge, EmptyState, HelpIcon, Icon, Table, ThemeProvider, type Column } from '@uma/ui';
import type { BudgetData } from './data.ts';
import { m } from './messages.ts';
import {
  CLASS_ICON,
  fmtInt,
  fmtValue,
  GRADE_TONE,
  skillClass,
  WHY_TONE,
  type CandidateRow,
  type PickRow,
} from './view.ts';

export function PickTable({
  rows,
  onSelect,
}: {
  rows: readonly PickRow[];
  onSelect: (key: string) => void;
}) {
  const columns: Column<PickRow>[] = [
    { key: 'name', header: m.result.skill, cell: (r) => r.candidate.name },
    {
      key: 'why',
      header: m.result.why,
      phone: { under: 'name' },
      cell: (r) => <Badge tone={WHY_TONE[r.why]}>{m.why[r.why]}</Badge>,
    },
    {
      key: 'grade',
      header: m.result.grade,
      phone: 'hide',
      cell: (r) =>
        r.candidate.grade ? (
          <Badge tone={GRADE_TONE[r.candidate.grade]}>{m.grades[r.candidate.grade]}</Badge>
        ) : null,
    },
    {
      key: 'cost',
      header: m.result.cost,
      numeric: true,
      cell: (r) => (r.candidate.cost == null ? '—' : fmtInt(r.candidate.cost)),
    },
    {
      key: 'value',
      header: (
        <span>
          {m.result.value} <HelpIcon>{m.result.valueHelp}</HelpIcon>
        </span>
      ),
      numeric: true,
      cell: (r) => fmtValue(r.candidate.value),
    },
  ];
  return (
    <Table
      caption={m.result.caption}
      columns={columns}
      rows={rows}
      rowKey={(r) => r.key}
      onRowClick={(r) => onSelect(r.key)}
      empty={<EmptyState icon="coins" title={m.result.empty} />}
    />
  );
}

export function CandidateTable({
  rows,
  selected,
  onSelect,
  data,
}: {
  rows: readonly CandidateRow[];
  selected: string | null;
  onSelect: (key: string) => void;
  data: BudgetData;
}) {
  const classOf = (r: CandidateRow) =>
    skillClass(r.row.skillId ? data.index.byId(r.row.skillId) : undefined, r.candidate);
  const columns: Column<CandidateRow>[] = [
    {
      key: 'name',
      header: m.result.skill,
      sortValue: (r) => r.row.name,
      cell: (r) => (
        <span class="spb-name">
          {r.picked && <Icon name="check" label={m.candidates.picked} />}
          <Icon name={CLASS_ICON[classOf(r)]} label={m.classes[classOf(r)]} />
          {r.row.name}
        </span>
      ),
    },
    {
      key: 'state',
      header: '',
      phone: { under: 'name' },
      cell: (r) =>
        r.row.owned ? (
          <Badge>{m.candidates.owned}</Badge>
        ) : r.candidate?.reason ? (
          <Badge tone={r.candidate.reason === 'unreviewed' ? 'warn' : 'neutral'}>
            {m.reasonText(r.candidate.reason)}
          </Badge>
        ) : r.row.required ? (
          <Badge tone="accent">{m.why.required}</Badge>
        ) : null,
    },
    {
      key: 'hint',
      header: m.candidates.hint,
      phone: { under: 'name', label: true },
      numeric: true,
      sortValue: (r) => r.row.hintLv ?? -1,
      cell: (r) => (r.row.hintLv == null ? '—' : `Lv${r.row.hintLv}`),
    },
    {
      key: 'cost',
      header: m.result.cost,
      numeric: true,
      sortValue: (r) => r.candidate?.cost ?? Infinity,
      cell: (r) => (r.candidate?.cost == null ? '—' : fmtInt(r.candidate.cost)),
    },
    {
      key: 'value',
      header: m.result.value,
      numeric: true,
      sortValue: (r) => r.candidate?.value ?? -1,
      cell: (r) => fmtValue(r.candidate?.value),
    },
    {
      key: 'ratio',
      header: '/100Pt',
      phone: 'hide',
      numeric: true,
      sortValue: (r) => r.candidate?.referenceRatio ?? -1,
      cell: (r) =>
        r.candidate?.referenceRatio == null ? '—' : (r.candidate.referenceRatio * 100).toFixed(2),
    },
  ];
  return (
    <ThemeProvider density="compact">
      <Table
        caption={m.candidates.caption}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.row.key}
        selectedKey={selected}
        onRowClick={(r) => onSelect(r.row.key)}
        initialSort={{ key: 'ratio', dir: 'desc' }}
        maxHeight="28rem"
        virtual
        empty={<EmptyState icon="coins" title={m.result.emptyNoRows} />}
      />
    </ThemeProvider>
  );
}
