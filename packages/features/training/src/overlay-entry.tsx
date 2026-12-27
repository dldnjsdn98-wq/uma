/**
 * 오버레이 진입점(데스크톱 apps/desktop renderer/overlay.ts, 안드로이드 패널 apps/android overlay.html이 부른다).
 * 셸·저장소·캡처 없이, 앱 창이 보낸 OverlaySnapshot만 그린다.
 * 데스크톱은 같은 출처 BroadcastChannel(`subscribeOverlay`), 안드로이드는 패널 WebView의 네이티브 다리(opts.subscribe)로 받는다.
 */
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { subscribeOverlay, type OverlayPage, type Platform } from '@uma/platform';
import { DEFAULT_THEME_ID, getTheme, installFonts, installTheme, ThemeProvider } from '@uma/ui';
import '@uma/ui/styles.css';
import { desktopOverlay, type FoldableState } from './desktop-overlay.ts';
import { OverlayMini } from './OverlayMini.tsx';
import { isOverlaySnapshot, type OverlaySnapshot } from './overlay-model.ts';
import { OverlayView } from './Overlay.tsx';
import { postOverlayAction } from './overlay-actions.ts';
import { m } from './messages.ts';
import './training.css';

export type OverlaySubscribe = (page: OverlayPage, cb: (data: unknown) => void) => () => void;

export interface MountOverlayOptions {
  /** 내용 받기(기본: BroadcastChannel의 subscribeOverlay). 안드로이드 패널이 바꿔 넣는다(T19) */
  subscribe?: OverlaySubscribe;
  /**
   * [이 이벤트 저장](TRN-10)을 누를 때. 기본(데스크톱 오버레이 창)은 training 안 채널로 앱 창에 알린다.
   * subscribe를 바꿔 넣은 곳(안드로이드 패널)은 이것도 넣어야 단추가 보인다(T19: PanelOutbound → intent)
   */
  onSaveEvent?: () => void;
  /** 일시 정지 중 [다시 시작](UI 점검 #10). 기본(데스크톱)은 training 안 채널. 안드로이드는 T19가 training.setPaused로 */
  onResume?: () => void;
  /** [AI에게 물어보기](TRN-17). 기본(데스크톱)은 training 안 채널. 요청은 앱 창에서만 나간다 */
  onAskAi?: () => void;
  /** [다시 연결](T15b). 기본(데스크톱)은 training 안 채널. 안드로이드는 넘기지 않는다 */
  onReconnect?: () => void;
  /** 빈 상태 [앱 열기](UI 점검 #10). 안드로이드는 open-app. 데스크톱은 계약의 showApp을 쓴다 */
  onOpenApp?: () => void;
}

function OverlayApp({
  platform,
  subscribe,
  onSaveEvent,
  onResume,
  onAskAi,
  onReconnect,
  onOpenApp,
}: {
  platform: Platform;
  subscribe: OverlaySubscribe;
  onSaveEvent?: (() => void) | undefined;
  onResume?: (() => void) | undefined;
  onAskAi?: (() => void) | undefined;
  onReconnect?: (() => void) | undefined;
  onOpenApp?: (() => void) | undefined;
}) {
  const [snap, setSnap] = useState<OverlaySnapshot | null>(null);
  const [win, setWin] = useState<FoldableState>({ open: true, clickThrough: false });
  const overlay = desktopOverlay(platform.overlay);
  const fold = overlay?.setCollapsed && ((on: boolean) => void overlay.setCollapsed!(on));
  const openApp = overlay?.showApp ? () => void overlay.showApp!(true) : onOpenApp;
  useEffect(
    () =>
      subscribe('training', (d) => {
        if (isOverlaySnapshot(d)) setSnap(d);
      }),
    [],
  );
  useEffect(() => overlay?.onState(setWin), []);
  // 접혀 있는 동안에도 값은 위의 subscribe로 계속 받는다
  if (win.collapsed && fold)
    return (
      <ThemeProvider density="compact">
        <OverlayMini snap={snap} onOpen={() => fold(false)} />
      </ThemeProvider>
    );
  return (
    <ThemeProvider density="compact">
      <OverlayView
        snap={snap}
        clickThrough={win.clickThrough}
        offHint={m.clickThroughOffHint(platform.kind)}
        onClickThrough={(on) => void platform.overlay?.setClickThrough(on)}
        onClose={() => void platform.overlay?.close()}
        {...(onSaveEvent ? { onSaveEvent } : {})}
        {...(onResume ? { onResume } : {})}
        {...(onAskAi ? { onAskAi } : {})}
        {...(onReconnect ? { onReconnect } : {})}
        {...(openApp ? { onOpenApp: openApp } : {})}
        {...(fold ? { onFold: () => fold(true) } : {})}
      />
    </ThemeProvider>
  );
}

export function mountTrainingOverlay(
  root: HTMLElement,
  platform: Platform,
  opts: MountOverlayOptions = {},
): void {
  installTheme(getTheme(DEFAULT_THEME_ID));
  installFonts();
  render(
    <OverlayApp
      platform={platform}
      subscribe={opts.subscribe ?? ((p, cb) => subscribeOverlay(p, cb))}
      onSaveEvent={
        opts.onSaveEvent ??
        (opts.subscribe ? undefined : () => void postOverlayAction({ type: 'save-event' }))
      }
      onResume={
        opts.onResume ??
        (opts.subscribe ? undefined : () => void postOverlayAction({ type: 'resume' }))
      }
      onAskAi={
        opts.onAskAi ??
        (opts.subscribe ? undefined : () => void postOverlayAction({ type: 'ask-ai' }))
      }
      onReconnect={
        opts.onReconnect ??
        (opts.subscribe ? undefined : () => void postOverlayAction({ type: 'reconnect' }))
      }
      onOpenApp={opts.onOpenApp}
    />,
    root,
  );
}
