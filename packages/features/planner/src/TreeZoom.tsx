import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Button, IconButton } from '@uma/ui';
import { m } from './messages.ts';

/** 축소·확대 단계. 맞춤은 이 범위 안에서 화면 폭에 맞춘다(그보다 넓으면 가로 스크롤) */
export const ZOOM_STEPS = [0.5, 0.6, 0.75, 0.9, 1] as const;
const MIN = ZOOM_STEPS[0];

/** 맞춤 배율: 폭이 남으면 1, 모자라면 줄이되 MIN 아래로는 줄이지 않는다 */
export const fitScale = (available: number, natural: number) =>
  natural > 0 && available > 0 ? Math.max(MIN, Math.min(1, available / natural)) : 1;

/** 지금 배율에서 한 단계 줄이거나 키운 배율 */
export function stepZoom(scale: number, dir: -1 | 1): number {
  if (dir < 0) return [...ZOOM_STEPS].reverse().find((s) => s < scale - 0.001) ?? MIN;
  return ZOOM_STEPS.find((s) => s > scale + 0.001) ?? 1;
}

/**
 * 트리 보기 배율(#05). 기본은 화면 폭 맞춤이고, 축소·확대 단추로 직접 정할 수 있다.
 * 배율은 transform으로 그리고, 바깥 상자 크기를 배율에 맞춰 잡아 스크롤 범위가 실제 크기와 같게 한다.
 */
export function TreeZoom({ children }: { children: ComponentChildren }) {
  const [manual, setManual] = useState<number | null>(null);
  const [fit, setFit] = useState(1);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const outer = box.current;
    const content = inner.current;
    if (!outer || !content) return;
    const measure = () => {
      // transform은 offset 크기에 영향이 없어 원래 크기를 그대로 잰다
      const w = content.offsetWidth;
      const h = content.offsetHeight;
      setSize((prev) => (prev && prev.w === w && prev.h === h ? prev : { w, h }));
      setFit(fitScale(outer.clientWidth, w));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(outer);
    ro.observe(content);
    return () => ro.disconnect();
  }, []);

  const scale = manual ?? fit;
  const percent = Math.round(scale * 100);
  return (
    <div class="pln-section">
      <div class="pln-row" role="group" aria-label={m.zoom.label}>
        <IconButton
          icon="minus"
          label={m.zoom.out}
          disabled={scale <= MIN + 0.001}
          onClick={() => setManual(stepZoom(scale, -1))}
        />
        <span aria-live="polite">{m.zoom.percent(percent)}</span>
        <IconButton
          icon="plus"
          label={m.zoom.in}
          disabled={scale >= 1 - 0.001}
          onClick={() => setManual(stepZoom(scale, 1))}
        />
        <Button
          size="sm"
          variant="ghost"
          aria-pressed={manual === null}
          disabled={manual === null}
          onClick={() => setManual(null)}
        >
          {m.zoom.fit}
        </Button>
      </div>
      <div ref={box} class="pln-scroll">
        <div
          class="pln-zoom"
          style={size ? { width: `${size.w * scale}px`, height: `${size.h * scale}px` } : undefined}
        >
          <div
            ref={inner}
            class="pln-zoom__inner"
            style={scale === 1 ? undefined : { transform: `scale(${scale})` }}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
