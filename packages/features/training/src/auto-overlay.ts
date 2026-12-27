/**
 * 게임 화면을 연결하면 오버레이가 저절로 뜨고 앱 창은 최소화된다(TRN-05, T15b). 끊기면 되돌린다.
 * 앱 창을 띄우고 내릴 수 있는 곳(`showApp`, 데스크톱)에서만. 사용자가 직접 연 오버레이는 건드리지 않는다
 */
import { computed, effect } from '@preact/signals';
import { getPlatform } from '@uma/runtime';
import { reconnecting } from './connect.ts';
import { desktopOverlay } from './desktop-overlay.ts';
import { overlayState } from './overlay-state.ts';
import { live, settings } from './state.ts';

export interface AutoOverlayInput {
  /** 연결됨 */
  live: boolean;
  /** 녹화 영상으로 연결했다 */
  video: boolean;
  /** 설정 [연결하면 오버레이로 보기] */
  enabled: boolean;
  /** 오버레이가 떠 있다 */
  open: boolean;
  /** 지금 떠 있는 것은 저절로 띄운 것이다 */
  mine: boolean;
}

/**
 * 무엇이 바뀌었을 때 할 일.
 * - 'show': 오버레이를 띄우고 앱 창을 내린다
 * - 'hide': 저절로 띄운 오버레이를 닫고 앱 창을 되돌린다
 * - 'app': 앱 창만 되돌린다(사용자가 오버레이를 닫아 아무 창도 안 남음)
 */
export function autoOverlayStep(
  changed: 'live' | 'overlay',
  i: AutoOverlayInput,
): 'show' | 'hide' | 'app' | null {
  if (changed === 'overlay') return i.mine && !i.open ? 'app' : null;
  if (!i.live) return i.mine ? 'hide' : null;
  return i.enabled && !i.video && !i.open && !i.mine ? 'show' : null;
}

/** 이 플랫폼에서 쓸 수 있는지 */
export const canAutoOverlay = (): boolean => !!desktopOverlay(getPlatform().overlay)?.showApp;
export const autoOverlayOn = computed(() => settings.value.value.autoOverlay !== false);
export const setAutoOverlay = (on: boolean): Promise<void> =>
  settings.update((s) => ({ ...s, autoOverlay: on })).catch(() => undefined);

/** 게임을 창 모드로 두라는 안내: 게임 화면을 처음 연결할 때까지 */
export const showWindowTip = (): boolean => canAutoOverlay() && !settings.value.value.windowTipSeen;

export function wireAutoOverlay(): (() => void) | undefined {
  const overlay = desktopOverlay(getPlatform().overlay);
  const showApp = overlay?.showApp?.bind(overlay);
  if (!overlay || !showApp) return undefined;
  let mine = false;
  let wasOpen = overlayState.peek().open;
  /** 앞의 일이 끝난 뒤에 그때의 상태로 정한다: 띄우는 사이에 끊길 수 있다 */
  let last: Promise<unknown> = Promise.resolve();
  const next = (changed: 'live' | 'overlay') => {
    last = last.then(() => step(changed)).catch(() => undefined);
  };
  const step = async (changed: 'live' | 'overlay') => {
    const source = live.peek()?.source;
    if (source && source.kind !== 'video' && !settings.value.peek().windowTipSeen)
      void settings.update((s) => ({ ...s, windowTipSeen: true })).catch(() => undefined);
    const todo = autoOverlayStep(changed, {
      live: !!source,
      video: source?.kind === 'video',
      enabled: autoOverlayOn.peek(),
      open: overlayState.peek().open,
      mine,
    });
    if (!todo) return;
    if (todo === 'show') {
      const { clickThrough } = settings.value.peek();
      mine = await overlay.open('training', { clickThrough, inactive: true });
      if (mine) await showApp(false);
      return;
    }
    mine = false;
    if (todo === 'hide') await overlay.close();
    await showApp(true);
  };
  const offLive = effect(() => {
    // 다시 연결하는 동안의 끊김은 끊긴 것이 아니다
    if (!live.value && reconnecting.value) return;
    next('live');
  });
  const offOpen = effect(() => {
    const { open } = overlayState.value;
    if (wasOpen && !open) next('overlay');
    wasOpen = open;
  });
  return () => {
    offLive();
    offOpen();
  };
}
