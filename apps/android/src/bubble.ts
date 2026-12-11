/**
 * 버블 알림(TRN-07·CAP, T19 2단계). 앱이 화면을 읽는 동안 게임 위 버블로 알린다.
 * - 보유·인자 실시간 인식(가져오기): 화면을 읽기 시작하면 버블을 띄우고, 검토 목록에 모인 종류 수를 배지 "N"으로.
 * - 육성 도우미: 이벤트 화면이 뜨면 패널을 펼치고 배지 "!"(선택지 자동 펼침).
 * 프레임·그림은 다루지 않는다(숫자·요약 값만).
 */
import { effect } from '@preact/signals';
import type { AndroidBridge, Platform, PlatformOverlay } from '@uma/platform';
import { liveFound } from '@uma/feature-import/selectors';

/** 육성 오버레이 값(OverlaySnapshot) 중 버블이 보는 부분만 */
const eventOnScreen = (data: unknown): boolean | null => {
  if (!data || typeof data !== 'object' || (data as { v?: unknown }).v !== 1) return null;
  return (data as { event?: unknown }).event != null;
};

export interface BubbleState {
  found: number;
  event: boolean;
}

/** 배지 글자: 보유 인식 중 발견 수가 먼저, 아니면 이벤트 표시 */
export const badgeText = (s: BubbleState): string | null =>
  s.found > 0 ? String(s.found) : s.event ? '!' : null;

export function wireBubble(bridge: AndroidBridge, platform: Platform): Platform {
  const state: BubbleState = { found: 0, event: false };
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

  const base = platform.overlay;
  if (!base) return platform;
  const overlay: PlatformOverlay = {
    ...base,
    publish(page, data) {
      base.publish(page, data);
      const ev = eventOnScreen(data);
      if (ev === null) return;
      if (ev && !state.event) void bridge.overlay.setExpanded(true).catch(() => undefined);
      state.event = ev;
      render();
    },
  };
  return { ...platform, overlay };
}
