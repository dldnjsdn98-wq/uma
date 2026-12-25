/**
 * 오버레이 창(T15, main 전용): 게임 창 옆에 붙여 두는 항상 위 작은 창 하나.
 * 표시 전용이다. 내용은 앱 창이 BroadcastChannel로 보낸 요약 값만 그리고(overlay.html), 게임에 입력을 보내지 않는다.
 * 클릭 통과를 켜면 마우스가 아래 창으로 간다(끄기는 앱 창에서). 위치·크기는 설정 파일에 기억한다.
 */
import type { OverlayPage, OverlayState } from '@uma/platform';

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** BrowserWindow에서 쓰는 부분 */
export interface OverlayWindowLike {
  isDestroyed(): boolean;
  show(): void;
  focus(): void;
  close(): void;
  getBounds(): Bounds;
  setIgnoreMouseEvents(ignore: boolean, opts?: { forward?: boolean }): void;
  setAlwaysOnTop(flag: boolean, level?: 'screen-saver' | 'floating'): void;
  on(event: 'closed' | 'moved' | 'resized', cb: () => void): void;
}

export interface OverlayServiceDeps {
  create(page: OverlayPage, bounds: Bounds | undefined): OverlayWindowLike;
  bounds(): Bounds | undefined;
  saveBounds(b: Bounds): void;
  onState(s: OverlayState): void;
}

const OVERLAY_PAGES: readonly OverlayPage[] = ['training'];
export const OVERLAY_SIZE = { width: 340, height: 560, minWidth: 260, minHeight: 200 } as const;

/** 저장된 위치 검사: 숫자·최소 크기(너무 크면 잘라 냄) */
export function parseBounds(v: unknown): Bounds | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  const n = (k: string) =>
    typeof o[k] === 'number' && Number.isFinite(o[k]) ? (o[k] as number) : NaN;
  const b = { x: n('x'), y: n('y'), width: n('width'), height: n('height') };
  if (Object.values(b).some(Number.isNaN)) return undefined;
  if (b.width < OVERLAY_SIZE.minWidth || b.height < OVERLAY_SIZE.minHeight) return undefined;
  return {
    x: Math.round(b.x),
    y: Math.round(b.y),
    width: Math.round(Math.min(b.width, 1600)),
    height: Math.round(Math.min(b.height, 2000)),
  };
}

/** 잡아서 옮길 수 있는 머리 줄 높이와, 화면에 걸쳐 있어야 하는 최소 폭 */
const GRIP = { height: 32, width: 80 } as const;

/**
 * 저장된 위치가 지금 화면들에서 보이는지 본다. 머리 줄을 잡을 수 없으면(보조 모니터를 뗀 경우 등) 주 화면 안으로
 * 옮긴다. 이 창은 작업 표시줄에 없어 화면 밖에 뜨면 되돌릴 방법이 없다.
 * areas: 화면마다 작업 영역. 첫 번째가 주 화면.
 */
export function fitBounds(b: Bounds, areas: readonly Bounds[]): Bounds {
  const main = areas[0];
  const reachable = areas.some(
    (a) =>
      Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x) >= GRIP.width &&
      b.y >= a.y - GRIP.height / 2 &&
      b.y + GRIP.height <= a.y + a.height,
  );
  if (!main || reachable) return b;
  const width = Math.min(b.width, main.width);
  const height = Math.min(b.height, main.height);
  const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);
  return {
    x: clamp(b.x, main.x, main.x + main.width - width),
    y: clamp(b.y, main.y, main.y + main.height - height),
    width,
    height,
  };
}

export function createOverlayService(d: OverlayServiceDeps) {
  let win: OverlayWindowLike | null = null;
  let clickThrough = false;
  const alive = () => (win && !win.isDestroyed() ? win : null);
  const emit = () => d.onState({ open: !!alive(), clickThrough });
  const apply = (w: OverlayWindowLike) => w.setIgnoreMouseEvents(clickThrough, { forward: true });

  return {
    open(page: unknown, wantClickThrough: unknown): boolean {
      if (typeof page !== 'string' || !OVERLAY_PAGES.includes(page as OverlayPage)) return false;
      clickThrough = wantClickThrough === true;
      const existing = alive();
      if (existing) {
        apply(existing);
        existing.show();
        emit();
        return true;
      }
      const w = d.create(page as OverlayPage, d.bounds());
      win = w;
      w.setAlwaysOnTop(true, 'screen-saver');
      apply(w);
      const remember = () => {
        if (!w.isDestroyed()) d.saveBounds(w.getBounds());
      };
      w.on('moved', remember);
      w.on('resized', remember);
      w.on('closed', () => {
        if (win === w) win = null;
        clickThrough = false;
        emit();
      });
      emit();
      return true;
    },
    close(): void {
      alive()?.close();
    },
    setClickThrough(on: unknown): void {
      clickThrough = on === true;
      const w = alive();
      if (w) apply(w);
      emit();
    },
    state: (): OverlayState => ({ open: !!alive(), clickThrough }),
  };
}
