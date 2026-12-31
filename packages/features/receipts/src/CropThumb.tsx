import { useEffect, useRef } from 'preact/hooks';
import type { Entry } from './store.ts';
import { useMediaUrl } from './thumbs.ts';

/** 썸네일 + 잘릴 영역(빨강) */
export function CropThumb({ entry, size }: { entry: Entry; size: 'sm' | 'lg' }) {
  const url = useMediaUrl(entry.mediaId, 'thumb');
  const ref = useRef<HTMLCanvasElement>(null);
  const { top, bottom, left, right } = entry.crop;
  useEffect(() => {
    const c = ref.current;
    if (!c || !url) return;
    const img = new Image();
    img.onload = () => {
      const w = size === 'lg' ? Math.min(320, img.width) : 72;
      const h = Math.round((img.height * w) / img.width);
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, w, h);
      const danger = getComputedStyle(c).getPropertyValue('--uma-danger').trim();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = danger || 'red'; // uma-style-ok: 캔버스 기본값(토큰이 없을 때만)
      const t = (h * top) / 100;
      const b = (h * bottom) / 100;
      ctx.fillRect(0, 0, w, t);
      ctx.fillRect(0, h - b, w, b);
      ctx.fillRect(0, t, (w * left) / 100, h - t - b);
      ctx.fillRect(w - (w * right) / 100, t, (w * right) / 100, h - t - b);
      ctx.globalAlpha = 1;
    };
    img.src = url;
  }, [url, top, bottom, left, right, size]);
  return (
    <canvas
      ref={ref}
      class={`receipts-thumb receipts-thumb--${size}`}
      role="img"
      aria-label={entry.name || undefined}
    />
  );
}
