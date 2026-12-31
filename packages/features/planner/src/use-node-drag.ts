import { useRef, useState } from 'preact/hooks';

/** 이만큼 움직여야 끌기로 본다(px). 그 전에 놓으면 누르기다 */
const DRAG_THRESHOLD = 5;

const nodeAtPoint = (x: number, y: number) => {
  const el = document.elementFromPoint(x, y)?.closest('[data-node]');
  return el ? Number(el.getAttribute('data-node')) : null;
};

export interface DragHandleProps {
  onPointerDown: (e: PointerEvent) => void;
  onPointerMove: (e: PointerEvent) => void;
  onPointerUp: (e: PointerEvent) => void;
  onPointerCancel: () => void;
}

/** 칸 끌어 옮기기(포인터). 놓은 칸이 있으면 onDrop을 부른다 */
export function useNodeDrag(disabled: boolean, onDrop: (from: number, to: number) => void) {
  const [over, setOver] = useState<number | null>(null);
  const drag = useRef<{ from: number; x: number; y: number; active: boolean } | null>(null);
  const handleProps = (i: number): DragHandleProps => ({
    onPointerDown: (e) => {
      if (disabled) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      drag.current = { from: i, x: e.clientX, y: e.clientY, active: false };
    },
    onPointerMove: (e) => {
      const d = drag.current;
      if (!d) return;
      if (!d.active && Math.hypot(e.clientX - d.x, e.clientY - d.y) >= DRAG_THRESHOLD)
        d.active = true;
      if (d.active) setOver(nodeAtPoint(e.clientX, e.clientY));
    },
    onPointerUp: (e) => {
      const d = drag.current;
      drag.current = null;
      setOver(null);
      if (!d?.active) return;
      const to = nodeAtPoint(e.clientX, e.clientY);
      if (to !== null && to !== d.from) onDrop(d.from, to);
    },
    onPointerCancel: () => {
      drag.current = null;
      setOver(null);
    },
  });
  return {
    /** 지금 끌고 있는 칸 위에 있는 칸 */
    over,
    /** 끌고 있는 칸 */
    from: () => drag.current?.from ?? null,
    handleProps,
  };
}
