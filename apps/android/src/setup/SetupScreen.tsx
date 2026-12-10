import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useState } from 'preact/hooks';
import type { AndroidBridge, AndroidPermissionStatus, Platform } from '@uma/platform';
import { Badge, Button, HelpIcon, PageHeader } from '@uma/ui';
import { checkFrame } from './frame-check.ts';
import { M } from './messages.ts';
import './setup.css';

/**
 * 권한·배터리 최적화 예외 안내와 첫 캡처 점검(T19). 처음 실행할 때와 권한이 빠졌을 때 앱 대신 먼저 뜬다.
 * 허용 순서: 알림 → 다른 앱 위에 표시 → 배터리 최적화 예외 → 화면 캡처 시험.
 */

function Row(props: { label: string; help: string; children: ComponentChildren }) {
  return (
    <div class="uma-shell-settings__row">
      <span class="uma-shell-settings__label">
        {props.label}
        <HelpIcon label={`${props.label} 도움말`}>{props.help}</HelpIcon>
      </span>
      <span class="uma-shell-settings__actions">{props.children}</span>
    </div>
  );
}

function Allow(props: { ok: boolean; onAllow: () => void }) {
  return props.ok ? (
    <Badge tone="ok" icon="check">
      {M.allowed}
    </Badge>
  ) : (
    <Button size="sm" variant="primary" onClick={props.onAllow}>
      {M.allow}
    </Button>
  );
}

type CaptureResult =
  | { state: 'idle' | 'testing' | 'canceled' | 'none' }
  | { state: 'ok' | 'black'; width: number; height: number };

/** 첫 프레임 하나를 받아 검은 화면인지 본다(프레임은 32×32로 줄여 밝기만 읽고 바로 버린다) */
async function testCapture(platform: Platform): Promise<CaptureResult> {
  const src = await platform.capture?.start(undefined, { label: '점검' });
  if (!src) return { state: 'canceled' };
  const timer = setTimeout(() => src.stop(), 8000);
  try {
    for await (const f of src.frames()) {
      const canvas = new OffscreenCanvas(32, 32);
      const ctx = canvas.getContext('2d')!;
      if ('close' in f.pixels) {
        ctx.drawImage(f.pixels as unknown as ImageBitmap, 0, 0, 32, 32);
        f.pixels.close();
      }
      const { black } = checkFrame(ctx.getImageData(0, 0, 32, 32));
      return { state: black ? 'black' : 'ok', width: f.width, height: f.height };
    }
    return { state: 'none' };
  } finally {
    clearTimeout(timer);
    src.stop();
  }
}

function CaptureRow({ platform }: { platform: Platform }) {
  const [r, setR] = useState<CaptureResult>({ state: 'idle' });
  const run = async () => {
    setR({ state: 'testing' });
    try {
      setR(await testCapture(platform));
    } catch {
      setR({ state: 'none' });
    }
  };
  return (
    <Row label={M.capture} help={M.captureHelp}>
      {r.state === 'ok' && (
        <Badge tone="ok" icon="check">
          {M.captureOk(r.width, r.height)}
        </Badge>
      )}
      {r.state === 'black' && (
        <Badge tone="danger" icon="warning" title={M.captureBlackHelp}>
          {M.captureBlack}
        </Badge>
      )}
      {r.state === 'none' && <Badge tone="warn">{M.captureNone}</Badge>}
      {r.state === 'canceled' && <Badge>{M.captureCanceled}</Badge>}
      <Button size="sm" loading={r.state === 'testing'} onClick={run}>
        {r.state === 'testing' ? M.testing : M.test}
      </Button>
    </Row>
  );
}

export function SetupScreen(props: {
  bridge: AndroidBridge;
  platform: Platform;
  onDone: () => void;
}) {
  const { bridge, platform } = props;
  const [perm, setPerm] = useState<AndroidPermissionStatus | null>(null);
  const [bubble, setBubble] = useState(false);

  const refresh = useCallback(async () => {
    setPerm(await bridge.device.permissions());
    setBubble((await bridge.overlay.state()).shown);
  }, [bridge]);

  useEffect(() => {
    void refresh();
    // 설정 화면에서 돌아오면 다시 읽는다
    const onVis = () => document.visibilityState === 'visible' && void refresh();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [refresh]);

  const act = (fn: () => Promise<unknown>) => () => void fn().finally(refresh);
  const samsung = perm?.manufacturer.toLowerCase().includes('samsung') ?? false;

  return (
    <main class="android-setup">
      <PageHeader
        title={M.title}
        actions={
          <Button variant="primary" onClick={props.onDone}>
            {M.openApp}
          </Button>
        }
      />
      <section class="uma-shell-settings">
        <div>
          <Row label={M.notifications} help={M.notificationsHelp}>
            <Allow
              ok={!!perm?.notifications}
              onAllow={act(() => bridge.device.requestNotifications())}
            />
          </Row>
          <Row label={M.overlay} help={M.overlayHelp}>
            <Allow ok={!!perm?.overlay} onAllow={act(() => bridge.overlay.requestPermission())} />
          </Row>
          <Row
            label={M.battery}
            help={samsung ? `${M.batteryHelp} ${M.batterySamsung}` : M.batteryHelp}
          >
            <Allow
              ok={!!perm?.batteryUnrestricted}
              onAllow={act(() => bridge.device.requestBatteryUnrestricted())}
            />
          </Row>
          <CaptureRow platform={platform} />
          <Row label={M.bubble} help={M.overlayHelp}>
            <Button
              size="sm"
              disabled={!perm?.overlay}
              onClick={act(() => (bubble ? bridge.overlay.hide() : bridge.overlay.show()))}
            >
              {bubble ? M.hide : M.show}
            </Button>
          </Row>
        </div>
        <div class="android-setup__foot">
          <Button
            variant="ghost"
            size="sm"
            icon="settings"
            onClick={act(() => bridge.device.openAppSettings())}
          >
            {M.appSettings}
          </Button>
        </div>
      </section>
    </main>
  );
}

/** 필수 권한(알림·오버레이)이 빠졌는지 */
export const needsSetup = (p: AndroidPermissionStatus): boolean => !p.notifications || !p.overlay;
