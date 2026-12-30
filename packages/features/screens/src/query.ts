import { matchText } from '@uma/core';
import { TAG_MAX, TAGS_PER_ITEM, type ScreenEntry } from './store.ts';

/** 보관함 목록 계산(순수 함수). 1000장 이상에서도 한 번 훑기로 끝난다. */

export type ScreenSort = 'new' | 'old';

export interface ScreenQuery {
  text?: string;
  /** 모두 가진 항목만(AND) */
  tags?: readonly string[];
  sort?: ScreenSort;
}

export function filterScreens(entries: readonly ScreenEntry[], q: ScreenQuery): ScreenEntry[] {
  const text = q.text?.trim() ?? '';
  const tags = q.tags ?? [];
  const out = entries.filter(({ value }) => {
    for (const t of tags) if (!value.tags.includes(t)) return false;
    return !text || matchText(text, [value.name, value.memo, ...value.tags]);
  });
  const dir = q.sort === 'old' ? 1 : -1;
  // ISO 시각은 문자열 비교로 정렬된다. 같으면 id로 고정 순서.
  out.sort((a, b) =>
    a.value.createdAt === b.value.createdAt
      ? a.id < b.id
        ? -dir
        : dir
      : a.value.createdAt < b.value.createdAt
        ? -dir
        : dir,
  );
  return out;
}

/** 태그별 개수(많은 순, 같으면 가나다순) */
export function tagCounts(entries: readonly ScreenEntry[]): { tag: string; count: number }[] {
  const m = new Map<string, number>();
  for (const { value } of entries) for (const t of value.tags) m.set(t, (m.get(t) ?? 0) + 1);
  return [...m]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'ko'));
}

/** 태그 입력 정리: 앞뒤 공백·앞의 #을 떼고 공백은 하나로, 길이 제한. 빈 값이면 null */
export function cleanTag(raw: string): string | null {
  const t = raw
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^#+\s*/, '')
    .slice(0, TAG_MAX);
  return t ? t : null;
}

/** 쉼표·줄바꿈으로 여러 개를 한 번에 넣을 수 있다. 중복과 개수 상한을 지킨다 */
export function addTags(current: readonly string[], raw: string): string[] {
  const out = [...current];
  for (const part of raw.split(/[,\n]/)) {
    const t = cleanTag(part);
    if (t && !out.includes(t) && out.length < TAGS_PER_ITEM) out.push(t);
  }
  return out;
}

// ─── 가상 격자 ─────────────────────────────────────────

export interface GridWindowInput {
  count: number;
  columns: number;
  /** 한 줄 높이 + 줄 간격(px) */
  rowHeight: number;
  /** 격자 맨 위에서부터 화면 위쪽까지 거리(px, 음수면 격자가 아직 아래에 있음) */
  scrollTop: number;
  /** 보이는 높이(px) */
  viewport: number;
  /** 위아래로 더 그릴 줄 수 */
  overscan?: number;
}

export interface GridWindow {
  /** 그릴 항목 범위 [start, end) */
  start: number;
  end: number;
  /** 그린 첫 줄의 위치(px) */
  offset: number;
  /** 격자 전체 높이(px) */
  total: number;
}

/** 보이는 줄만 그리기 위한 범위. 1000장이어도 화면에 있는 수십 장만 DOM에 둔다. */
export function gridWindow(i: GridWindowInput): GridWindow {
  const columns = Math.max(1, Math.floor(i.columns));
  const rowHeight = Math.max(1, i.rowHeight);
  const rows = Math.ceil(i.count / columns);
  const total = rows * rowHeight;
  const overscan = i.overscan ?? 2;
  const firstRow = Math.max(0, Math.floor(i.scrollTop / rowHeight) - overscan);
  const lastRow = Math.min(rows, Math.ceil((i.scrollTop + i.viewport) / rowHeight) + overscan);
  if (lastRow <= firstRow) return { start: 0, end: 0, offset: 0, total };
  return {
    start: firstRow * columns,
    end: Math.min(i.count, lastRow * columns),
    offset: firstRow * rowHeight,
    total,
  };
}

/**
 * 폰의 칸 폭: 세 칸이 들어가게 줄이되, 칸이 `min`보다 좁아질 화면이면 원래 칸(두 칸)으로 둔다.
 * 공용 이미지 격자(`uma-image-grid`)의 폰 규칙과 같다.
 */
export function phoneCell(width: number, cell: number, gap: number, min: number): number {
  const third = Math.floor((width - 2 * gap) / 3);
  return third < min ? cell : Math.min(cell, third);
}

/** 너비에 들어가는 열 수 */
export function columnsFor(width: number, cell: number, gap: number): number {
  return Math.max(1, Math.floor((width + gap) / (cell + gap)));
}
