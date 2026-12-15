import { signal, type ReadonlySignal } from '@preact/signals';
import { kstDate, msUntilKstMidnight } from '@uma/core';

const today = signal(kstDate());
let timer: ReturnType<typeof setTimeout> | null = null;

function schedule() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(refresh, msUntilKstMidnight() + 1000);
}

/** 날짜를 다시 읽고 자정 타이머를 새로 건다(절전·백그라운드에서는 타이머가 늦거나 멈출 수 있다) */
function refresh() {
  today.value = kstDate();
  schedule();
}

function onVisible() {
  if (document.visibilityState === 'visible') refresh();
}

/**
 * 오늘(KST) 날짜 시그널. 자정이 지나면 바뀐다(현행: 로드 시 1회 계산 → 출시 판정 미갱신).
 * 출시 판정은 이 값을 기준으로 computed를 만든다.
 */
export const todayKst: ReadonlySignal<string> = today;

/**
 * 자정 갱신 타이머 시작(앱 시작 때 한 번). 화면이 다시 보이거나(visibilitychange: 절전 해제,
 * 안드로이드 앱 복귀 포함) 창이 포커스를 얻으면 날짜를 다시 읽는다.
 */
export function startTodayClock(): () => void {
  if (timer || typeof window === 'undefined') return () => {};
  refresh();
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', refresh);
  window.addEventListener('pageshow', refresh);
  return () => {
    if (timer) clearTimeout(timer);
    timer = null;
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('focus', refresh);
    window.removeEventListener('pageshow', refresh);
  };
}
