import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Badge, ImageCard } from '@uma/ui';
import { titleOf } from './labels.ts';
import { m } from './messages.ts';
import { columnsFor, gridWindow, phoneCell } from './query.ts';
import type { ScreenEntry } from './store.ts';
import { useThumb } from './thumbs.ts';

/** 격자 칸: ImageCard 112, 비율 3:4(세로 스크린샷이 많다) */
const CELL = 112;
const RATIO = 0.75;
/** 폰에서 세 칸으로 줄일 때의 가장 좁은 칸(공용 이미지 격자와 같게) */
const PHONE_MIN = 96;
const PHONE = '(max-width: 640px)';

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return null; // 창 전체가 스크롤된다
}

/** 격자의 크기와 스크롤 위치를 잰다(스크롤·창 크기·격자 너비가 바뀔 때마다). */
function useGridView() {
  const ref = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({
    width: 800,
    top: 0,
    viewport: 900,
    rowHeight: CELL / RATIO + 12,
    gap: 12,
    cell: CELL,
  });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    let scroller: HTMLElement | null = null;
    const measure = () => {
      frame = 0;
      const rect = el.getBoundingClientRect();
      const base = scroller ? scroller.getBoundingClientRect().top : 0;
      const viewport = scroller ? scroller.clientHeight : window.innerHeight;
      const rows = rowsRef.current;
      const gap = rows ? parseFloat(getComputedStyle(rows).rowGap) || 0 : 12;
      const phone = typeof matchMedia === 'function' && matchMedia(PHONE).matches;
      const cell = phone ? phoneCell(rect.width, CELL, gap, PHONE_MIN) : CELL;
      const tile = rows?.firstElementChild as HTMLElement | null;
      const rowHeight = tile ? tile.offsetHeight + gap : cell / RATIO + gap;
      setView((v) => {
        const next = { width: rect.width, top: base - rect.top, viewport, rowHeight, gap, cell };
        return Object.keys(next).every(
          (k) => Math.abs(next[k as keyof typeof next] - v[k as keyof typeof v]) < 1,
        )
          ? v
          : next;
      });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    scroller = scrollParent(el);
    const target: HTMLElement | Window = scroller ?? window;
    target.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    ro?.observe(el);
    measure();
    return () => {
      target.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      ro?.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return { ref, rowsRef, view };
}

interface GridProps {
  items: readonly ScreenEntry[];
  selecting: boolean;
  selected: ReadonlySet<string>;
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
}

/** 보이는 줄만 DOM에 둔다(1000장이어도 화면에 있는 수십 칸). */
export function VirtualGrid({ items, selecting, selected, onOpen, onToggle }: GridProps) {
  const { ref, rowsRef, view } = useGridView();
  const columns = columnsFor(view.width, view.cell, view.gap);
  const win = gridWindow({
    count: items.length,
    columns,
    rowHeight: view.rowHeight,
    scrollTop: view.top,
    viewport: view.viewport,
    overscan: 3,
  });
  const rowsStyle = {
    '--screens-cols': String(columns),
    '--screens-cell': `${view.cell}px`,
    transform: `translateY(${win.offset}px)`,
  } as Record<string, string>;

  return (
    <div
      ref={ref}
      class="screens-grid"
      style={{ height: `${win.total}px` }}
      role="list"
      aria-label={m.count(items.length)}
      data-testid="screens-grid"
    >
      <div ref={rowsRef} class="screens-grid__rows" style={rowsStyle}>
        {items.slice(win.start, win.end).map((e) => (
          <Tile
            key={e.id}
            entry={e}
            selected={selecting ? selected.has(e.id) : undefined}
            onClick={() => (selecting ? onToggle(e.id) : onOpen(e.id))}
          />
        ))}
      </div>
    </div>
  );
}

function Tile({
  entry,
  selected,
  onClick,
}: {
  entry: ScreenEntry;
  selected: boolean | undefined;
  onClick: () => void;
}) {
  const src = useThumb(entry.value.mediaId);
  return (
    <div role="listitem" data-testid="screens-tile">
      <ImageCard
        src={src}
        alt={titleOf(entry)}
        size={CELL}
        ratio={RATIO}
        selected={selected}
        onClick={onClick}
        overlay={
          selected ? (
            <span class="screens-check">
              <Badge tone="accent" icon="check">
                {m.select}
              </Badge>
            </span>
          ) : undefined
        }
      />
    </div>
  );
}
