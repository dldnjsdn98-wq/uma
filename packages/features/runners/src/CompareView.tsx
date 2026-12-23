import { useMemo, useState } from 'preact/hooks';
import { Badge, Chip, ChipGroup, Table, toast, type Column } from '@uma/ui';
import { m } from './messages.ts';
import { analyze, type CheckContext } from './state.ts';
import { COMPARE_MAX, COMPARE_MIN, type Runner } from './store.ts';
import {
  compareRows,
  STATUS_ICON,
  STATUS_TONE,
  type CompareCell,
  type CompareRow,
  type SkillNames,
} from './view.ts';

/** 부족·확인 필요는 배지를 붙이고, 충족은 글자만 둔다(표에서 눈에 띄어야 할 것만) */
function Cell({ cell }: { cell: CompareCell }) {
  const { status, text } = cell;
  if (status == null || status === 'pass') return <>{text}</>;
  return (
    <span class="runners-cell">
      {text}
      <Badge tone={STATUS_TONE[status]} icon={STATUS_ICON[status]}>
        {m.status[status]}
      </Badge>
    </span>
  );
}

/** 저장한 주자 2~4명을 같은 목표로 나란히 본다(RUN-04) */
export function CompareView({
  runners,
  ctx,
  names,
}: {
  runners: readonly Runner[];
  ctx: CheckContext;
  names: SkillNames;
}) {
  const [picked, setPicked] = useState<readonly string[]>(() =>
    runners.slice(0, COMPARE_MAX).map((r) => r.id),
  );
  const list = runners.filter((r) => picked.includes(r.id));
  const rows = useMemo(
    () =>
      list.length >= COMPARE_MIN
        ? compareRows(
            list.map((r) => analyze(r, ctx)),
            names,
          )
        : [],
    [runners, picked, ctx],
  );
  const toggle = (id: string) => {
    if (picked.includes(id)) setPicked(picked.filter((x) => x !== id));
    else if (list.length >= COMPARE_MAX) toast.show(m.compare.max(COMPARE_MAX));
    else setPicked([...picked, id]);
  };
  const columns: Column<CompareRow>[] = [
    { key: 'label', header: m.compare.item, cell: (r) => r.label },
    ...list.map((runner, i) => ({
      key: runner.id,
      header: runner.name,
      cell: (r: CompareRow) => <Cell cell={r.cells[i]!} />,
    })),
  ];
  return (
    <div class="runners-stack" data-testid="runner-compare">
      <ChipGroup label={m.compare.pick}>
        {runners.map((r) => (
          <Chip key={r.id} selected={picked.includes(r.id)} onClick={() => toggle(r.id)}>
            {r.name}
          </Chip>
        ))}
      </ChipGroup>
      {rows.length === 0 ? (
        <p class="uma-muted runners-text">{m.compare.need(COMPARE_MIN)}</p>
      ) : (
        <Table columns={columns} rows={rows} rowKey={(r) => r.key} caption={m.compare.caption} />
      )}
    </div>
  );
}
