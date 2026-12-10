import { signal, type ReadonlySignal } from '@preact/signals';
import { kstDate, msUntilKstMidnight } from '@uma/core';

const today = signal(kstDate());
let timer: ReturnType<typeof setTimeout> | null = null;

function schedule() {
  timer = setTimeout(() => {
    today.value = kstDate();
    schedule();
  }, msUntilKstMidnight() + 1000);
}

/**
 * 오늘(KST) 날짜 시그널. 자정이 지나면 바뀐다(현행: 로드 시 1회 계산 → 출시 판정 미갱신).
 * 출시 판정은 이 값을 기준으로 computed를 만든다.
 */
export const todayKst: ReadonlySignal<string> = today;

/** 자정 갱신 타이머 시작(앱 시작 때 한 번). */
export function startTodayClock(): () => void {
  if (timer || typeof window === 'undefined') return () => {};
  today.value = kstDate();
  schedule();
  return () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
}
