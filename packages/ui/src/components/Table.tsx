import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { Icon } from './Icon.tsx';

export interface Column<R> {
  key: string;
  header: ComponentChildren;
  /** 셀 내용. 없으면 row[key] */
  cell?: (row: R) => ComponentChildren;
  /** 정렬 값. 있으면 머리글을 눌러 정렬할 수 있다 */
  sortValue?: (row: R) => number | string;
  /** 숫자 열(오른쪽 정렬, 고정폭 숫자) */
  numeric?: boolean;
  width?: string;
}

export interface TableProps<R> {
  columns: readonly Column<R>[];
  rows: readonly R[];
  rowKey: (row: R) => string;
  /** 표 설명(스크린리더) */
  caption?: string;
  /** 행이 없을 때(EmptyState 권장) */
  empty?: ComponentChildren;
  /** 행을 누르면(Enter·Space 포함) — 보통 Drawer로 상세를 연다 */
  onRowClick?: (row: R) => void;
  /** 선택한 행(황동 옅은 배경) */
  selectedKey?: string | null;
  /** 처음 정렬 */
  initialSort?: { key: string; dir: 'asc' | 'desc' };
  /** 표 높이 제한(넘치면 스크롤, 머리글 고정) */
  maxHeight?: string;
}

/** 데이터 표: 카드 대신 레일선 행(docs/05 5.3). 행 높이는 밀도를 따른다. 좁은 화면에서는 가로 스크롤. */
export function Table<R>({
  columns,
  rows,
  rowKey,
  caption,
  empty,
  onRowClick,
  selectedKey,
  initialSort,
  maxHeight,
}: TableProps<R>) {
  const [sort, setSort] = useState(initialSort ?? null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return rows;
    const get = col.sortValue;
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = get(a);
      const y = get(b);
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });
  }, [rows, columns, sort]);

  if (rows.length === 0 && empty) return <>{empty}</>;

  return (
    <div class="uma-table-wrap" style={maxHeight ? { maxHeight } : undefined}>
      <table class="uma-table">
        {caption && <caption class="uma-visually-hidden">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((c) => {
              const active = sort?.key === c.key;
              const ariaSort = active
                ? sort!.dir === 'asc'
                  ? 'ascending'
                  : 'descending'
                : undefined;
              return (
                <th
                  key={c.key}
                  scope="col"
                  class={c.numeric ? 'uma-table__num' : undefined}
                  style={c.width ? { width: c.width } : undefined}
                  aria-sort={ariaSort}
                >
                  {c.sortValue ? (
                    <button
                      type="button"
                      class="uma-table__sort"
                      onClick={() =>
                        setSort(
                          active && sort!.dir === 'asc'
                            ? { key: c.key, dir: 'desc' }
                            : { key: c.key, dir: 'asc' },
                        )
                      }
                    >
                      {c.header}
                      {active && (
                        <Icon
                          name="chevron-down"
                          style={sort!.dir === 'asc' ? { transform: 'rotate(180deg)' } : undefined}
                        />
                      )}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr
              key={rowKey(r)}
              aria-selected={selectedKey !== undefined ? rowKey(r) === selectedKey : undefined}
              tabIndex={onRowClick ? 0 : undefined}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              onKeyDown={
                onRowClick
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onRowClick(r);
                      }
                    }
                  : undefined
              }
              style={onRowClick ? { cursor: 'pointer' } : undefined}
            >
              {columns.map((c) => (
                <td key={c.key} class={c.numeric ? 'uma-table__num' : undefined}>
                  {c.cell ? c.cell(r) : String((r as Record<string, unknown>)[c.key] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
