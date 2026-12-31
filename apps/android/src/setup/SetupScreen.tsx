import type { ComponentChildren } from 'preact';
import type { MutableRef } from 'preact/hooks';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
  ANDROID_CAPTURE_DEFAULTS,
  type AndroidBridge,
  type AndroidPermissionStatus,
} from '@uma/platform';
import { Badge, Button, HelpIcon, PageHeader } from '@uma/ui';
import { M } from './messages.ts';
import { nextRequired, requiredOf } from './needs-setup.ts';
import './setup.css';

/**
 * 권한·배터리 최적화 예외 안내와 첫 캡처 점검(T19). 처음 실행할 때와 권한이 빠졌을 때 앱 대신 먼저 뜬다.
 * 제목과 큰 버튼은 지금 할 일 하나를 말한다(docs/05 6장): 남은 필수가 있으면 그것을 허용하기, 다 했으면 [앱 열기].
 * 필수(알림, 다른 앱 위에 표시) → 권장(배터리 최적화 예외) → 시험(화면 캡처, 버블). 무엇이 남았든 [앱 열기]로 넘어갈 수 있다.
 */

function Row(props: {
  label: string;
  /** 이름 아래 한 줄: 왜 필요한지 */
  use: string;
  help: string;
  /** 줄 아래에 바로 보이는 설명(문제가 생겼을 때) */
  note?: string | undefined;
  children: ComponentChildren;
}) {
  return (
    <div class="uma-shell-settings__row">
      <span class="android-setup__name">
        <span class="uma-shell-settings__label">
          {props.label}
          <HelpIcon label={`${props.label} 도움말`}>{props.help}</HelpIcon>
        </span>
        <span class="uma-row__desc">{props.use}</span>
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

function Group(props: { title: string; children: ComponentChildren }) {
  return (
    <section aria-label={props.title}>
      <h2 class="uma-section-title">{props.title}</h2>
      {props.children}
    </section>
  );
}

function Allow(props: { ok: boolean; onAllow: () => void }) {
  return props.ok ? (
    <Badge tone="ok" icon="check">
      {M.allowed}
    </Badge>
  ) : (
    <Button size="sm" onClick={props.onAllow}>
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

/** 돌고 있는 시험 캡처. ownBubble = 버블은 사용자의 것이라 끝낼 때 그대로 둔다(시험이 띄운 것이면 내린다, D491) */
interface Trial {
  ownBubble: boolean;
}

/** 시험 캡처를 끄고, 네이티브가 함께 띄운 버블을 내린다 */
async function endTrial(bridge: AndroidBridge, { ownBubble }: Trial): Promise<void> {
  await bridge.capture.stop();
  if (!ownBubble) await bridge.overlay.hide().catch(() => undefined);
}

/**
 * 캡처 점검(완료 기준 1): [시험하기]로 캡처를 켜고, 게임으로 가서 몇 초 뒤 돌아와 [결과 보기]를 누른다.
 * 네이티브가 본 프레임 수와 거의 검은 프레임 수만 센다(그림은 남기지 않음). 검은 프레임이 있으면 게임이 캡처를 막는 것.
 * `trial`은 켜 달라고 한 때부터 끌 때까지 있다. 그대로 나가면 SetupScreen이 끈다(D428).
 */
function CaptureRow({
  bridge,
  trial,
  onChange,
}: {
  bridge: AndroidBridge;
  trial: MutableRef<Trial | null>;
  /** 켜거나 껐다: 버블이 함께 뜨고 내린다 */
  onChange: () => void;
}) {
  const [r, setR] = useState<CaptureState>({ state: 'idle' });
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    const mine: Trial = { ownBubble: true };
    trial.current = mine;
    try {
      // 읽지 못하면 사용자의 것으로 본다
      const before = await bridge.overlay.state().catch(() => null);
      mine.ownBubble = before?.shown ?? true;
      if (trial.current !== mine) return;
      const { started } = await bridge.capture.start(ANDROID_CAPTURE_DEFAULTS);
      // 기다리는 사이 나갔다: 늦게 켜진 것을 끈다
      if (started && trial.current !== mine)
        return void endTrial(bridge, mine).catch(() => undefined);
      if (!started) trial.current = null;
      setR({ state: started ? 'running' : 'canceled' });
      onChange();
    } catch {
      trial.current = null;
      setR({ state: 'none' });
    } finally {
      setBusy(false);
    }
  };
  const finish = async () => {
    setBusy(true);
    try {
      const s = await bridge.capture.stats();
      await endTrial(bridge, trial.current ?? { ownBubble: true });
      trial.current = null;
      onChange();
      setR(s.frames === 0 ? { state: 'none' } : { state: 'done', ...s });
    } finally {
      setBusy(false);
    }
  };
  const note =
    r.state === 'none'
      ? M.captureNoneNote
      : r.state !== 'done'
        ? undefined
        : r.black > 0
          ? M.captureBlackNote(r.black, r.frames)
          : M.captureOkNote(r.width, r.height, r.frames, r.area);
  return (
    <Row label={M.capture} use={M.captureUse} help={M.captureHelp} note={note}>
      {r.state === 'done' && r.black === 0 && (
        <Badge tone="ok" icon="check">
          {M.captureOk}
        </Badge>
      )}
      {r.state === 'done' && r.black > 0 && (
        <Badge tone="danger" icon="warning">
          {M.captureBlack}
        </Badge>
      )}
      {r.state === 'running' && <Badge tone="accent">{M.captureRunning}</Badge>}
      {r.state === 'none' && <Badge tone="warn">{M.captureNone}</Badge>}
      {r.state === 'canceled' && <Badge>{M.captureCanceled}</Badge>}
      {r.state === 'running' ? (
        <Button size="sm" loading={busy} onClick={finish}>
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

export function SetupScreen(props: {
  bridge: AndroidBridge;
  onDone: () => void;
  /** 시스템 뒤로 가기. 없으면(처음 켰을 때) 시스템에 맡긴다 */
  onBack?: (() => void) | undefined;
}) {
  const { bridge, onBack } = props;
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

  const trial = useRef<Trial | null>(null);
  /** 돌고 있는 시험 캡처를 끈다. 끄지 못해도 앱은 열려야 하므로 오류는 삼킨다 */
  const stopTrial = useCallback(async () => {
    const mine = trial.current;
    if (!mine) return;
    trial.current = null;
    await endTrial(bridge, mine).catch(() => undefined);
  }, [bridge]);
  useEffect(() => () => void stopTrial(), [stopTrial]);
  /** 시험 캡처를 끄고 나간다. 꺼져 있으면 바로 */
  const leave = useCallback(
    (then: () => void) => (trial.current ? void stopTrial().then(then) : then()),
    [stopTrial],
  );
  const openApp = () => leave(props.onDone);
  useEffect(() => {
    if (!onBack) return;
    // MainActivity가 보낸다. 처리했다고 알리지 않으면 이전 주소로만 가고 화면은 그대로 남는다(D476)
    const back = (e: Event) => {
      e.preventDefault();
      leave(onBack);
    };
    window.addEventListener('uma:back', back);
    return () => window.removeEventListener('uma:back', back);
  }, [onBack, leave]);

  const act = (fn: () => Promise<unknown>) => () => void fn().finally(refresh);
  const toggleBubble = () => {
    // 시험하는 동안 직접 띄운 버블은 시험이 끝나도 둔다
    if (!bubble && trial.current) trial.current.ownBubble = true;
    return bubble ? bridge.overlay.hide() : bridge.overlay.show();
  };
  const next = perm && nextRequired(perm);
  const allow = {
    notifications: act(() => bridge.device.requestNotifications()),
    overlay: act(() => bridge.overlay.requestPermission()),
  };
  const required = perm ? requiredOf(perm) : [];
  const samsung = perm?.manufacturer.toLowerCase().includes('samsung') ?? false;

  return (
    <main class="android-setup">
      <PageHeader
        kind="sentence"
        title={M.title[!perm ? 'loading' : (next ?? 'done')]}
        note={
          <span class="android-setup__progress" role="status">
            {perm && M.progress(required.filter(Boolean).length, required.length)}
          </span>
        }
      />
      <div class="uma-shell-settings">
        <Group title={M.required}>
          <Row label={M.notifications} use={M.notificationsUse} help={M.notificationsHelp}>
            <Allow ok={!!perm?.notifications} onAllow={allow.notifications} />
          </Row>
          <Row label={M.overlay} use={M.overlayUse} help={M.overlayHelp}>
            <Allow ok={!!perm?.overlay} onAllow={allow.overlay} />
          </Row>
        </Group>
        <Group title={M.recommended}>
          <Row
            label={M.battery}
            use={M.batteryUse}
            help={samsung ? `${M.batteryHelp}. ${M.batterySamsung}` : M.batteryHelp}
          >
            <Allow
              ok={!!perm?.batteryUnrestricted}
              onAllow={act(() => bridge.device.requestBatteryUnrestricted())}
            />
          </Row>
        </Group>
        <Group title={M.trial}>
          <CaptureRow bridge={bridge} trial={trial} onChange={() => void refresh()} />
          <Row label={M.bubble} use={M.bubbleUse} help={M.bubbleHelp}>
            <Button size="sm" disabled={!perm?.overlay} onClick={act(toggleBubble)}>
              {bubble ? M.hide : M.show}
            </Button>
          </Row>
        </Group>
        <div class="android-setup__more">
          <Button
            variant="ghost"
            size="sm"
            icon="settings"
            onClick={act(() => bridge.device.openAppSettings())}
          >
            {M.appSettings}
          </Button>
        </div>
      </div>
      <div class="android-setup__foot">
        {next && (
          <Button variant="primary" size="lg" block onClick={allow[next]}>
            {M.next[next]}
          </Button>
        )}
        <Button variant={next ? 'secondary' : 'primary'} size="lg" block onClick={openApp}>
          {M.openApp}
        </Button>
      </div>
    </main>
  );
}
