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
import { isOverlaySnapshot, type OverlaySnapshot } from './model.ts';
import { OverlayView } from './Overlay.tsx';
import { m } from './messages.ts';
import './training.css';

export type OverlaySubscribe = (page: OverlayPage, cb: (data: unknown) => void) => () => void;

export interface MountOverlayOptions {
  /** 내용 받기(기본: BroadcastChannel의 subscribeOverlay). 안드로이드 패널이 바꿔 넣는다(T19) */
  subscribe?: OverlaySubscribe;
}

function OverlayApp({ platform, subscribe }: { platform: Platform; subscribe: OverlaySubscribe }) {
  const [snap, setSnap] = useState<OverlaySnapshot | null>(null);
  const [clickThrough, setClickThrough] = useState(false);
  useEffect(
    () =>
      subscribe('training', (d) => {
        if (isOverlaySnapshot(d)) setSnap(d);
      }),
    [],
  );
  useEffect(() => platform.overlay?.onState((s) => setClickThrough(s.clickThrough)), []);
  return (
    <ThemeProvider density="compact">
      <OverlayView
        snap={snap}
        clickThrough={clickThrough}
        offHint={m.clickThroughOffHint(platform.kind)}
        onClickThrough={(on) => void platform.overlay?.setClickThrough(on)}
        onClose={() => void platform.overlay?.close()}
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
    />,
    root,
  );
}
