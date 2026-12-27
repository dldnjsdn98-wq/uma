/**
 * 버블 알림(TRN-07·CAP, T19 2단계). 앱이 화면을 읽는 동안 게임 위 버블로 알린다.
 * - 보유·인자 실시간 인식(가져오기): 화면을 읽기 시작하면 버블을 띄우고, 검토 목록에 모인 종류 수를 배지 "N"으로.
 * - 육성 도우미: 이벤트 화면이 뜨면 배지 "!"와 함께 설정한 방식으로 알린다(TRN-07):
 *   자동 펼침(기본, 선택지가 바로 보임 — 설정하면 몇 초 뒤 접힘) / 배지만 / 진동.
 * - 패널의 "가져오기" 카드: 인식 상태(화면 종류·발견 수·진단)를 `overlay.publish('imports', …)`로 보내고,
 *   카드의 [일시정지]는 `imports.setPaused` intent로 넘긴다.
 * - 육성 패널의 [이 이벤트 저장](TRN-10)은 `training.saveUnknownEvent`, [다시 시작]은 `training.setPaused({ paused: false })` intent로 넘긴다.
 * 프레임·그림은 다루지 않는다(숫자·요약 값만).
 */
import { effect } from '@preact/signals';
import type { AndroidBridge, Platform, PlatformOverlay } from '@uma/platform';
import { intents } from '@uma/runtime';
import type { ColorMode } from '@uma/ui';
import { liveFound, liveStatus } from '@uma/feature-import/selectors';

/** 패널의 가져오기 카드 → 앱: 일시정지·다시 시작 */
export const isImportsPause = (m: unknown): m is { type: 'imports-pause'; paused: boolean } =>
  !!m &&
  typeof m === 'object' &&
  (m as { type?: unknown }).type === 'imports-pause' &&
  typeof (m as { paused?: unknown }).paused === 'boolean';

/** 패널의 [이 이벤트 저장](TRN-10) → 앱: 저장 대화상자 열기 */
export const isTrainingSaveEvent = (m: unknown): m is { type: 'training-save-event' } =>
  !!m && typeof m === 'object' && (m as { type?: unknown }).type === 'training-save-event';

/** 패널의 [다시 시작](라이브 일시 정지 중) → 앱: 인식 다시 시작 */
export const isTrainingResume = (m: unknown): m is { type: 'training-resume' } =>
  !!m && typeof m === 'object' && (m as { type?: unknown }).type === 'training-resume';

/** 패널의 [AI에게 물어보기](TRN-17) → 앱: 사용자가 누른 자리에서만 온다. 요청은 앱 화면을 거쳐 네이티브에서만 나간다 */
export const isTrainingAskAi = (m: unknown): m is { type: 'training-ask-ai' } =>
  !!m && typeof m === 'object' && (m as { type?: unknown }).type === 'training-ask-ai';

/**
 * 육성 오버레이 값(OverlaySnapshot) 중 버블이 보는 부분만: 이벤트 화면인지.
 * 데이터에서 찾은 이벤트(event)뿐 아니라 못 찾은 이벤트(unknownEvent, TRN-10 [이 이벤트 저장] 대상)도 이벤트다 —
 * 그래야 배지 "!"·알림 방식(자동 펼침/진동)이 같게 동작해 저장 단추를 볼 수 있다.
 */
export const eventOnScreen = (data: unknown): boolean | null => {
  if (!data || typeof data !== 'object' || (data as { v?: unknown }).v !== 1) return null;
  const d = data as { event?: unknown; unknownEvent?: unknown };
  return d.event != null || d.unknownEvent != null;
};

/** 그 이벤트를 방금 [이 이벤트 저장]으로 저장했는지: 할 일이 끝났으므로 배지를 지우고 다시 알리지 않는다 */
const eventSaved = (data: unknown): boolean =>
  (data as { event?: { saved?: unknown } | null }).event?.saved === true;

export interface BubbleState {
  found: number;
  event: boolean;
}

/** 배지 글자: 보유 인식 중 발견 수가 먼저, 아니면 이벤트 표시 */
export const badgeText = (s: BubbleState): string | null =>
  s.found > 0 ? String(s.found) : s.event ? '!' : null;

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
  const state: BubbleState = { found: 0, event: false };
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
    const { running, count } = liveFound.value;
    if (!running) announced = false;
    // 화면을 읽기 시작하면(발견 0건이어도) 버블을 띄운다. 배지는 발견이 있을 때만
    if (running && !announced) {
      announced = true;
      void bridge.overlay.show().catch(() => false);
    }
    state.found = running ? count : 0;
    render();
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
  effect(() => base.publish('imports', liveStatus.value));
  bridge.overlay.onMessage((m) => {
    if (isImportsPause(m))
      void intents.send('imports.setPaused', { paused: m.paused }).catch(() => undefined);
    // 패널이 open-app도 함께 보내 앱 화면이 앞으로 온다(대화상자가 거기서 열림)
    else if (isTrainingSaveEvent(m))
      void intents.send('training.saveUnknownEvent', {}).catch(() => undefined);
    else if (isTrainingResume(m))
      void intents.send('training.setPaused', { paused: false }).catch(() => undefined);
    else if (isTrainingAskAi(m)) void intents.send('training.askAi', {}).catch(() => {});
  });
  const overlay: PlatformOverlay = {
    ...base,
    publish(page, data) {
      base.publish(page, data);
      const ev = eventOnScreen(data);
      if (ev === null) return;
      const saved = eventSaved(data);
      if (ev && !onScreen && !saved) alertEvent();
      onScreen = ev;
      state.event = ev && !saved;
      render();
    },
  };
  return { ...platform, overlay };
}
