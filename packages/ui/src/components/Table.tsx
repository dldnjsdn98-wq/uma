import type { ComponentChildren, RefObject, TargetedEvent } from 'preact';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Icon } from './Icon.tsx';
import { focusables } from './layers.ts';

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
  /**
   * 폰(640px 이하)에서 이 열을 어떻게 할지. 핵심 열이 화면 밖으로 밀리지 않게 보조 열을 줄인다.
   * - `'hide'`: 열을 숨긴다(상세 드로어 등 다른 곳에서 볼 수 있는 값)
   * - `{ under: 'name' }`: 열을 숨기고 그 열(key) 셀 아래 둘째 줄로 접어 보인다.
   *   `label: true`면 머리글을 앞에 붙인다("발동 구간 중반")
   */
  phone?: 'hide' | { under: string; label?: boolean };
  /** 좁은 창(1023px 이하: 세로 태블릿·작은 창)부터 숨긴다. 폰에서도 숨는다 */
  narrow?: 'hide';
}

interface Sort {
  key: string;
  dir: 'asc' | 'desc';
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
  initialSort?: Sort;
  /** 표 높이 제한(넘치면 스크롤, 머리글 고정) */
  maxHeight?: string;
  /**
   * 가상 스크롤: 보이는 행(+ 앞뒤 여유)만 그린다. maxHeight와 함께 쓴다.
   * 행 높이는 첫 행을 재서 쓰므로 행마다 높이가 같아야 한다(한 줄 셀).
   */
  virtual?: boolean;
}

/** 이 수보다 행이 적으면 가상 스크롤을 켜도 전부 그린다 */
const VIRTUAL_MIN_ROWS = 60;
const OVERSCAN = 8;

/** 보이는 행 범위 계산(순수, 테스트용 export) */
export function virtualWindow(
  total: number,
  scrollTop: number,
  viewport: number,
  rowHeight: number,
  overscan = OVERSCAN,
): { start: number; end: number } {
  if (rowHeight <= 0) return { start: 0, end: total };
  const count = Math.ceil(viewport / rowHeight);
  // 목록이 줄어 스크롤 위치가 끝을 넘으면 마지막 화면을 보인다
  const first = Math.min(Math.floor(scrollTop / rowHeight), Math.max(0, total - count));
  const start = Math.max(0, first - overscan);
  const end = Math.min(total, first + count + overscan);
  return { start, end: Math.max(start, end) };
}

/** 열의 숨김 클래스(폰·좁은 창) */
function colClass<R>(c: Column<R>): string | undefined {
  const cls = [
    c.numeric && 'uma-table__num',
    c.narrow === 'hide' && 'uma-table__col--narrow-hide',
    c.phone && 'uma-table__col--phone-hide',
  ].filter(Boolean);
  return cls.length ? cls.join(' ') : undefined;
}

/** 정렬한 행(순수). 정렬 값이 없는 열이면 받은 순서 그대로 */
function sortRows<R>(
  rows: readonly R[],
  columns: readonly Column<R>[],
  sort: Sort | null,
): readonly R[] {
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
}

/** 폰에서 다른 열 아래로 접히는 열들(대상 열 key → 접히는 열) */
function stackedColumns<R>(columns: readonly Column<R>[]): Map<string, Column<R>[]> {
  const map = new Map<string, Column<R>[]>();
  for (const c of columns) {
    if (typeof c.phone !== 'object') continue;
    const list = map.get(c.phone.under) ?? [];
    list.push(c);
    map.set(c.phone.under, list);
  }
  return map;
}

/**
 * 가상 스크롤 상태: 보이는 행 범위와 위아래 빈 높이(px).
 * 행이 적으면(`VIRTUAL_MIN_ROWS`) 켜 달라고 해도 전부 그린다.
 */
function useVirtualRows(total: number, enabled: boolean) {
  const wrap = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLTableSectionElement>(null);
  const [scroll, setScroll] = useState({ top: 0, viewport: 600 });
  const [rowHeight, setRowHeight] = useState(0);
  const on = enabled && total >= VIRTUAL_MIN_ROWS;
  useLayoutEffect(() => {
    if (!on) return;
    const el = wrap.current;
    if (!el) return;
    const measure = () => {
      setScroll((s) => ({ ...s, viewport: el.clientHeight || s.viewport }));
      const row = body.current?.querySelector<HTMLElement>('tr[data-row]');
      if (row && row.offsetHeight > 0) setRowHeight(row.offsetHeight);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [on]);

  if (!on)
    return { wrap, body, on, start: 0, end: total, before: 0, after: 0, onScroll: undefined };
  const height = rowHeight || 40;
  const { start, end } = virtualWindow(total, scroll.top, scroll.viewport, height);
  return {
    wrap,
    body,
    on,
    start,
    end,
    before: start * height,
    after: (total - end) * height,
    onScroll: (e: TargetedEvent<HTMLDivElement>) => {
      const el = e.currentTarget;
      setScroll({ top: el.scrollTop, viewport: el.clientHeight || scroll.viewport });
    },
  };
}

/** 넘쳐서 스크롤해야 하는데 안에 포커스를 받을 것이 없는지(1px은 반올림 차이) */
function needsTabStop(wrap: HTMLElement): boolean {
  const overflows =
    wrap.scrollHeight > wrap.clientHeight + 1 || wrap.scrollWidth > wrap.clientWidth + 1;
  // 폰에서 숨긴 열의 버튼은 포커스를 받지 못한다
  return overflows && !focusables(wrap).some((el) => el.getClientRects().length > 0);
}

/** 표가 감싼 요소보다 넓은지(1px은 반올림 차이). 셀 안에 뜬 요소는 세지 않게 표 자체의 폭을 본다 */
function isWide(wrap: HTMLElement): boolean {
  return (wrap.querySelector('table')?.offsetWidth ?? 0) > wrap.clientWidth + 1;
}

/**
 * 그린 뒤 재는 값. 그릴 때마다, 그리고 크기가 바뀔 때 다시 본다. drawn: 표를 그렸는지
 * - tabStop: 감싼 요소가 키보드 스크롤용 포커스를 받아야 하는지(D161)
 * - wide: 가로 스크롤이 필요한지. 재기 전에는 넘친다고 본다
 */
function useOverflow(wrap: RefObject<HTMLElement>, drawn: boolean) {
  const [tabStop, setTabStop] = useState(false);
  const [wide, setWide] = useState(true);
  const measure = (el: HTMLElement) => {
    setTabStop(needsTabStop(el));
    setWide(isWide(el));
  };
  useLayoutEffect(() => {
    if (wrap.current) measure(wrap.current);
  });
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure(el));
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [drawn]);
  return { tabStop, wide };
}

/** 머리글 칸. 정렬할 수 있는 열이면 누를 때마다 오름차순 ↔ 내림차순 */
function HeaderCell<R>({
  column: c,
  sort,
  onSort,
}: {
  column: Column<R>;
  sort: Sort | null;
  onSort: (sort: Sort) => void;
}) {
  const dir = sort?.key === c.key ? sort.dir : null;
  const ariaSort = dir ? (dir === 'asc' ? 'ascending' : 'descending') : undefined;
  return (
    <th
      scope="col"
      class={colClass(c)}
      style={c.width ? { width: c.width } : undefined}
      aria-sort={ariaSort}
    >
      {c.sortValue ? (
        <button
          type="button"
          class="uma-table__sort"
          onClick={() =>
            onSort(dir === 'asc' ? { key: c.key, dir: 'desc' } : { key: c.key, dir: 'asc' })
          }
        >
          {c.header}
          {dir && (
            <Icon
              name="chevron-down"
              style={dir === 'asc' ? { transform: 'rotate(180deg)' } : undefined}
            />
          )}
        </button>
      ) : (
        c.header
      )}
    </th>
  );
}

/** 그리지 않은 행만큼 자리를 채우는 빈 행(가상 스크롤) */
function SpacerRow({ height }: { height: number }) {
  return <tr aria-hidden="true" class="uma-table__spacer" style={{ height: `${height}px` }} />;
}

const CONTROLS = 'button, a[href], input, select, textarea, label, summary, [role="button"]';

/**
 * 행 안의 버튼·링크·입력칸에서 올라온 이벤트인지. 그 누름은 그 컨트롤 것이라 행을 열지 않는다.
 * (키를 행이 막으면 버튼을 키보드로 누를 수 없고, 막지 않으면 버튼 동작과 행 열기가 함께 일어난다)
 */
function fromControl(e: TargetedEvent<HTMLTableRowElement>): boolean {
  const control = (e.target as Element).closest(CONTROLS);
  return !!control && e.currentTarget.contains(control);
}

/**
 * 데이터 표: 카드 대신 레일선 행(docs/05 5.3). 행 높이는 밀도를 따른다.
 * 좁은 화면에서는 열마다 `phone`·`narrow`로 줄이고, 그래도 넘치면 가로 스크롤(가장자리 그림자로 알림).
 * 넘치지 않으면 머리글이 페이지를 따라 상단 바 아래에 붙는다.
 */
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
  virtual,
}: TableProps<R>) {
  const [sort, setSort] = useState<Sort | null>(initialSort ?? null);
  const sorted = useMemo(() => sortRows(rows, columns, sort), [rows, columns, sort]);

  const v = useVirtualRows(sorted.length, !!virtual);
  const stacked = useMemo(() => stackedColumns(columns), [columns]);
  const drawn = rows.length > 0 || !empty;
  const { tabStop, wide } = useOverflow(v.wrap, drawn);

  if (!drawn) return <>{empty}</>;

  const visible = v.on ? sorted.slice(v.start, v.end) : sorted;

  return (
    <div
      ref={v.wrap}
      class={`uma-table-wrap${wide || maxHeight ? '' : ' uma-table-wrap--page'}`}
      style={maxHeight ? { maxHeight } : undefined}
      onScroll={v.onScroll}
      // 이름은 표와 같다. 랜드마크를 늘리지 않으려고 region 대신 group을 쓴다
      {...(tabStop && { tabIndex: 0, role: 'group', 'aria-label': caption })}
    >
      <table class="uma-table" aria-rowcount={v.on ? sorted.length + 1 : undefined}>
        {caption && <caption class="uma-visually-hidden">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((c) => (
              <HeaderCell key={c.key} column={c} sort={sort} onSort={setSort} />
            ))}
          </tr>
        </thead>
        <tbody ref={v.body}>
          {v.before > 0 && <SpacerRow height={v.before} />}
          {visible.map((r, i) => (
            <tr
              key={rowKey(r)}
              data-row=""
              aria-rowindex={v.on ? v.start + i + 2 : undefined}
              aria-selected={selectedKey !== undefined ? rowKey(r) === selectedKey : undefined}
              tabIndex={onRowClick ? 0 : undefined}
              onClick={onRowClick ? (e) => fromControl(e) || onRowClick(r) : undefined}
              onKeyDown={
                onRowClick
                  ? (e) => {
                      if ((e.key === 'Enter' || e.key === ' ') && !fromControl(e)) {
                        e.preventDefault();
                        onRowClick(r);
                      }
                    }
                  : undefined
              }
              style={onRowClick ? { cursor: 'pointer' } : undefined}
            >
              {columns.map((c) => (
                <td key={c.key} class={colClass(c)}>
                  {renderCell(c, r)}
                  {stacked.get(c.key)?.map((s) => (
                    <span key={s.key} class="uma-table__stack">
                      {/* 공백: 이름과 값 사이에서 줄을 바꿀 수 있게 */}
                      {typeof s.phone === 'object' && s.phone.label && (
                        <>
                          <span class="uma-table__stack-label">{s.header}</span>{' '}
                        </>
                      )}
                      {renderCell(s, r)}
                    </span>
                  ))}
                </td>
              ))}
            </tr>
          ))}
          {v.after > 0 && <SpacerRow height={v.after} />}
        </tbody>
      </table>
    </div>
  );
}

function renderCell<R>(c: Column<R>, r: R): ComponentChildren {
  return c.cell ? c.cell(r) : String((r as Record<string, unknown>)[c.key] ?? '');
}
