import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { Badge, Chip, ChipGroup, toast } from '@uma/ui';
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

/**
 * 폰에서도 4명이 가로로 넘치지 않게 항목 이름을 값 위에 둔다(넓으면 왼쪽 열).
 * 줄 모양을 바꾸면 table 요소의 의미가 사라져 role로 적는다
 */
function CompareTable({
  runners,
  rows,
}: {
  runners: readonly Runner[];
  rows: readonly CompareRow[];
}) {
  return (
    <div
      role="table"
      aria-label={m.compare.caption}
      class="runners-compare"
      style={{ '--runners-count': runners.length }}
    >
      <div role="row" class="uma-row runners-compare__row">
        <span role="columnheader" class="uma-muted">
          {m.compare.item}
        </span>
        {runners.map((r) => (
          <span key={r.id} role="columnheader" class="uma-strong">
            {r.name}
          </span>
        ))}
      </div>
      {rows.map((row) => (
        <div key={row.key} role="row" class="uma-row runners-compare__row">
          <span role="rowheader" class="uma-muted">
            {row.label}
          </span>
          {row.cells.map((cell, i) => (
            <span key={runners[i]!.id} role="cell">
              <Cell cell={cell} />
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

/** 저장한 주자 2~4명을 같은 목표로 나란히 본다(RUN-04) */
export function CompareView({
  runners,
  ctx,
  names,
  add,
}: {
  runners: readonly Runner[];
  ctx: CheckContext;
  names: SkillNames;
  /** 주자를 더하는 버튼 */
  add: ComponentChildren;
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
            ctx.profile.goal.pace,
          )
        : [],
    [runners, picked, ctx],
  );
  const toggle = (id: string) => {
    if (picked.includes(id)) setPicked(picked.filter((x) => x !== id));
    else if (list.length >= COMPARE_MAX) toast.show(m.compare.max(COMPARE_MAX));
    else setPicked([...picked, id]);
  };
  return (
    <div class="runners-stack" data-testid="runner-compare">
      <div class="runners-row">
        <ChipGroup label={m.compare.pick}>
          {runners.map((r) => (
            <Chip key={r.id} selected={picked.includes(r.id)} onClick={() => toggle(r.id)}>
              {r.name}
            </Chip>
          ))}
        </ChipGroup>
        {add}
      </div>
      {rows.length === 0 ? (
        <p class="uma-muted runners-text">{m.compare.need(COMPARE_MIN)}</p>
      ) : (
        <CompareTable runners={list} rows={rows} />
      )}
    </div>
  );
}
