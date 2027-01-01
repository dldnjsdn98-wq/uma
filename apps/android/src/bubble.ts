/**
 * 버블 알림(TRN-07·CAP, T19 2단계). 앱이 화면을 읽는 동안 게임 위 버블로 알린다.
 * - 보유·인자 실시간 인식(가져오기): 화면을 읽기 시작하면 버블을 띄우고, 검토 목록에 모인 종류 수를 배지 "N"으로.
 *   육성 화면을 읽는 동안(`trainingNow`)에는 숫자를 보이지 않는다.
 * - 육성 도우미: 이벤트 화면이 뜨면 배지 "!"와 함께 설정한 방식으로 알린다(TRN-07):
 *   자동 펼침(기본, 선택지가 바로 보임 — 설정하면 몇 초 뒤 접힘) / 배지만 / 진동.
 * - 패널의 "가져오기" 카드: 인식 상태(화면 종류·발견 수·진단)를 `overlay.publish('imports', …)`로 보내고,
 *   패널의 단추는 모두 intent로 넘긴다(`panelIntent`).
 * 프레임·그림은 다루지 않는다(숫자·요약 값만).
 */
import { effect, signal } from '@preact/signals';
import type { AndroidBridge, Platform, PlatformOverlay } from '@uma/platform';
import { intents } from '@uma/runtime';
import type { ColorMode } from '@uma/ui';
import { liveEpoch, liveFound, liveScreen, liveStatus } from '@uma/feature-import/selectors';
import { eventOnScreen } from './event-on-screen.ts';
import type { OwnOutcome } from './overlay/protocol.ts';
import { trainingNow } from './training-now.ts';

/** 버블에서 마지막으로 저장하거나 되돌린 결과. 가져오기 카드가 보인다 */
export const ownOutcome = signal<OwnOutcome | null>(null);
let working = false;
/** 결과 번호. 결과를 지운 뒤에도 이어서 매긴다: 카드가 닫은 결과를 번호로 기억한다 */
let outcomes = 0;

/** 육성 패널 단추 이름의 한도. 뒤에 대상 id가 붙을 수 있다 */
const ACTION_MAX = 200;

/** 하는 동안 또 눌러도 한 번만 한다. 오류도 결과로 남겨 카드에 알린다 */
async function settle(
  did: OwnOutcome['did'],
  run: () => Promise<Partial<OwnOutcome>>,
): Promise<void> {
  if (working) return;
  working = true;
  try {
    const epoch = liveEpoch.value;
    const skipped = did === 'apply' ? (liveStatus.value.own?.check ?? 0) : 0;
    const done = await run().catch(() => ({ ok: false }));
    // 기다리는 사이 인식을 끝냈으면 결과를 보일 카드가 없다(D457)
    // 목록을 비웠으면 그 결과는 지금 목록의 것이 아니다(D480)
    if (!liveStatus.value.running || epoch !== liveEpoch.value) return;
    const id = ++outcomes;
    ownOutcome.value = {
      ...{ id, did, ok: true, count: 0, skipped, partial: false, edited: false, kept: 0 },
      ...done,
      left: liveStatus.value.own?.ready ?? 0,
    };
  } finally {
    working = false;
  }
}

const saveOwnFactors = () =>
  settle('apply', async () => {
    const r = await intents.send('imports.applyFactors', {});
    return { count: r.saved, partial: !!r.failed, edited: !!r.edited };
  });

const undoOwnFactors = () =>
  settle('undo', async () => {
    const r = await intents.send('imports.undoApplyFactors', {});
    return { count: r.removed, kept: r.kept };
  });

/**
 * 패널이 보낸 메시지 → 부를 intent. 모르는 이름이나 모양이 다른 값은 null(버린다). 모두 사용자가 단추를 누른 자리에서만 온다.
 * - 가져오기 카드: 일시정지·다시 시작, [본인 인자 저장]·[되돌리기](T19b)
 * - 육성: [이 이벤트 저장](TRN-10, 패널이 open-app도 함께 보내 대화상자가 앱에서 열린다), [다시 시작],
 *   [AI에게 물어보기](TRN-17, 요청은 앱을 거쳐 네이티브에서만 나간다), 그 밖의 단추(이름은 training이 가린다)
 */
export function panelIntent(message: unknown): (() => Promise<unknown>) | null {
  if (!message || typeof message !== 'object') return null;
  const m = message as { type?: unknown; paused?: unknown; action?: unknown };
  switch (m.type) {
    case 'imports-pause': {
      const { paused } = m;
      return typeof paused === 'boolean'
        ? () => intents.send('imports.setPaused', { paused })
        : null;
    }
    case 'imports-apply':
      return saveOwnFactors;
    case 'imports-undo':
      return undoOwnFactors;
    case 'training-save-event':
      return () => intents.send('training.saveUnknownEvent', {});
    case 'training-resume':
      return () => intents.send('training.setPaused', { paused: false });
    case 'training-ask-ai':
      return () => intents.send('training.askAi', {});
    case 'training-action': {
      const { action } = m;
      return typeof action === 'string' && action && action.length <= ACTION_MAX
        ? () => intents.send('training.overlayAction', { type: action })
        : null;
    }
    default:
      return null;
  }
}

/** 그 이벤트를 방금 [이 이벤트 저장]으로 저장했는지: 할 일이 끝났으므로 배지를 지우고 다시 알리지 않는다 */
const eventSaved = (data: unknown): boolean =>
  (data as { event?: { saved?: unknown } | null }).event?.saved === true;

export interface BubbleState {
  found: number;
  event: boolean;
  /** 육성 화면을 읽는 중 */
  training: boolean;
}

/** 배지 글자: 발견 수가 먼저, 아니면 이벤트 표시. 육성 중에는 이벤트 표시만 */
export const badgeText = (s: BubbleState): string | null =>
  s.found > 0 && !s.training ? String(s.found) : s.event ? '!' : null;

/** 이벤트 알림 방식(설정 > 폰). collapseSec 0 = 자동으로 접지 않음 */
export interface BubblePrefs {
  alert: 'expand' | 'badge' | 'vibrate';
  collapseSec: number;
}

const DEFAULT_PREFS: BubblePrefs = { alert: 'badge', collapseSec: 0 };

/** 앱 설정의 색 모드를 버블·패널에 넘긴다(D342). 저장된 설정을 읽은 뒤에 부른다: 먼저 부르면 기본값이 잠깐 칠해진다 */
export const syncColorMode = (bridge: AndroidBridge, mode: () => ColorMode) =>
  effect(() => void bridge.overlay.setColorMode?.(mode()).catch(() => undefined));

export function wireBubble(
  bridge: AndroidBridge,
  platform: Platform,
  prefs: () => BubblePrefs = () => DEFAULT_PREFS,
): Platform {
  const state: BubbleState = { found: 0, event: false, training: false };
  const training = trainingNow();
  /** 이벤트 화면이 떠 있는지(저장한 이벤트 포함). 새로 뜰 때만 알린다 */
  let onScreen = false;
  let shown: string | null | undefined;
  const render = () => {
    const text = badgeText(state);
    if (text === shown) return;
    shown = text;
    void bridge.overlay.setBadge(text).catch(() => undefined);
  };

  let announced = false;
  effect(() => {
    void liveEpoch.value;
    ownOutcome.value = null;
  });
  effect(() => {
    const { running, count } = liveFound.value;
    if (!running) {
      announced = false;
      ownOutcome.value = null;
    }
    // 화면을 읽기 시작하면(발견 0건이어도) 버블을 띄운다. 배지는 발견이 있을 때만
    if (running && !announced) {
      announced = true;
      // 인식을 준비하는 사이 공유가 끝났을 수 있다: 그때는 [중지]로 내린 버블을 되살리지 않는다(D493)
      void bridge.overlay.show({ whileCapturing: true }).catch(() => false);
    }
    state.found = running ? count : 0;
    state.training = training.now.value;
    render();
  });
  effect(() => training.screen(liveScreen.value));
  effect(() => {
    if (!liveFound.value.running) training.reset();
  });

  let collapseTimer: ReturnType<typeof setTimeout> | undefined;
  const alertEvent = () => {
    const p = prefs();
    clearTimeout(collapseTimer);
    if (p.alert === 'vibrate') {
      void bridge.device.vibrate(200).catch(() => undefined);
      return;
    }
    if (p.alert !== 'expand') return;
    void bridge.overlay.setExpanded(true).catch(() => undefined);
    if (p.collapseSec > 0)
      collapseTimer = setTimeout(
        () => void bridge.overlay.setExpanded(false).catch(() => undefined),
        p.collapseSec * 1000,
      );
  };

  const base = platform.overlay;
  if (!base) return platform;
  // 가져오기 카드: 배지와 같은 상태에서 만든 요약을 패널로(숫자·이름만)
  effect(() =>
    base.publish('imports', {
      ...liveStatus.value,
      outcome: ownOutcome.value,
      ...(training.now.value && { training: true }),
    }),
  );
  bridge.overlay.onMessage((m) => void panelIntent(m)?.().catch(() => undefined));
  const overlay: PlatformOverlay = {
    ...base,
    publish(page, data) {
      base.publish(page, data);
      const ev = eventOnScreen(data);
      if (ev === null) return;
      training.helper((data as { live?: unknown }).live === 'on');
      const saved = eventSaved(data);
      if (ev && !onScreen && !saved) alertEvent();
      onScreen = ev;
      state.event = ev && !saved;
      render();
    },
  };
  return { ...platform, overlay };
}
