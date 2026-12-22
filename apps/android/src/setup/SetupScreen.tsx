import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useState } from 'preact/hooks';
import {
  ANDROID_CAPTURE_DEFAULTS,
  type AndroidBridge,
  type AndroidPermissionStatus,
} from '@uma/platform';
import { Badge, Button, HelpIcon, PageHeader } from '@uma/ui';
import { M } from './messages.ts';
import './setup.css';

/**
 * 권한·배터리 최적화 예외 안내와 첫 캡처 점검(T19). 처음 실행할 때와 권한이 빠졌을 때 앱 대신 먼저 뜬다.
 * 허용 순서: 알림 → 다른 앱 위에 표시 → 배터리 최적화 예외 → 화면 캡처 시험.
 */

function Row(props: {
  label: string;
  help: string;
  /** 줄 아래에 바로 보이는 설명(문제가 생겼을 때) */
  note?: string | undefined;
  children: ComponentChildren;
}) {
  return (
    <div class="uma-shell-settings__row">
      <span class="uma-shell-settings__label">
        {props.label}
        <HelpIcon label={`${props.label} 도움말`}>{props.help}</HelpIcon>
      </span>
      <span class="uma-shell-settings__actions">{props.children}</span>
      {props.note && (
        <span class="android-setup__note" role="status">
          {props.note}
        </span>
      )}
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

type CaptureState =
  | { state: 'idle' | 'canceled' | 'none' | 'running' }
  | {
      state: 'done';
      frames: number;
      black: number;
      width: number;
      height: number;
      area?: { width: number; height: number };
    };

/**
 * 캡처 점검(완료 기준 1): [시험]으로 캡처를 켜고, 게임으로 가서 몇 초 뒤 돌아와 [확인]을 누른다.
 * 네이티브가 본 프레임 수와 거의 검은 프레임 수만 센다(그림은 남기지 않음). 검은 프레임이 있으면 게임이 캡처를 막는 것.
 */
function CaptureRow({ bridge }: { bridge: AndroidBridge }) {
  const [r, setR] = useState<CaptureState>({ state: 'idle' });
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try {
      const { started } = await bridge.capture.start(ANDROID_CAPTURE_DEFAULTS);
      setR({ state: started ? 'running' : 'canceled' });
    } catch {
      setR({ state: 'none' });
    } finally {
      setBusy(false);
    }
  };
  const finish = async () => {
    setBusy(true);
    try {
      const s = await bridge.capture.stats();
      await bridge.capture.stop();
      setR(s.frames === 0 ? { state: 'none' } : { state: 'done', ...s });
    } finally {
      setBusy(false);
    }
  };
  const blocked = r.state === 'done' && r.black > 0;
  return (
    <Row label={M.capture} help={M.captureHelp} note={blocked ? M.captureBlackHelp : undefined}>
      {r.state === 'done' && r.black === 0 && (
        <Badge tone="ok" icon="check">
          {M.captureOk(r.width, r.height, r.frames, r.area)}
        </Badge>
      )}
      {r.state === 'done' && r.black > 0 && (
        <Badge tone="danger" icon="warning">
          {M.captureBlack(r.black, r.frames)}
        </Badge>
      )}
      {r.state === 'running' && <Badge tone="accent">{M.captureRunning}</Badge>}
      {r.state === 'none' && <Badge tone="warn">{M.captureNone}</Badge>}
      {r.state === 'canceled' && <Badge>{M.captureCanceled}</Badge>}
      {r.state === 'running' ? (
        <Button size="sm" variant="primary" loading={busy} onClick={finish}>
          {M.check}
        </Button>
      ) : (
        <Button size="sm" loading={busy} onClick={start}>
          {M.test}
        </Button>
      )}
    </Row>
  );
}

export function SetupScreen(props: { bridge: AndroidBridge; onDone: () => void }) {
  const { bridge } = props;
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
          <CaptureRow bridge={bridge} />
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
