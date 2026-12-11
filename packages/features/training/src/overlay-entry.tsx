/**
 * 데스크톱 오버레이 창 진입점(apps/desktop renderer/overlay.ts가 부른다).
 * 셸·저장소·캡처 없이, 앱 창이 BroadcastChannel로 보낸 OverlaySnapshot만 그린다.
 */
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { subscribeOverlay, type Platform } from '@uma/platform';
import { DEFAULT_THEME_ID, getTheme, installFonts, installTheme, ThemeProvider } from '@uma/ui';
import '@uma/ui/styles.css';
import { isOverlaySnapshot, type OverlaySnapshot } from './model.ts';
import { OverlayView } from './Overlay.tsx';
import './training.css';

function OverlayApp({ platform }: { platform: Platform }) {
  const [snap, setSnap] = useState<OverlaySnapshot | null>(null);
  const [clickThrough, setClickThrough] = useState(false);
  useEffect(
    () =>
      subscribeOverlay('training', (d) => {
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
        onClickThrough={(on) => void platform.overlay?.setClickThrough(on)}
        onClose={() => void platform.overlay?.close()}
      />
    </ThemeProvider>
  );
}

export function mountTrainingOverlay(root: HTMLElement, platform: Platform): void {
  installTheme(getTheme(DEFAULT_THEME_ID));
  installFonts();
  render(<OverlayApp platform={platform} />, root);
}
