import type { Browser, Page } from '@playwright/test';

interface TraceEvent {
  name: string;
  ph: string;
  pid: number;
  tid: number;
  /** 스레드가 실제로 쓴 CPU 시간(µs) */
  tdur?: number;
  args?: { name?: string };
}

/**
 * 메인 스레드 작업 하나가 쓴 CPU 시간(ms) 재기(Chromium 추적 기록). 돌려준 함수를 부르면 멈추고 가장 긴 작업을 알려 준다.
 *
 * longtask(PerformanceObserver)는 벽시계 시간이라 다른 프로세스에 CPU를 빼앗긴 동안도 앱이 멈춘 것으로 센다.
 * 가장 긴 작업이 평소 30ms, CPU가 바쁘면 65ms로 재졌고 CPU 시간은 둘 다 22~30ms였다(2026-12-22 실측, D34).
 */
export async function traceMainThread(
  browser: Browser,
  page: Page,
): Promise<() => Promise<number>> {
  await browser.startTracing(page, { categories: ['toplevel', '__metadata'] });
  return async () => {
    const { traceEvents } = JSON.parse((await browser.stopTracing()).toString()) as {
      traceEvents: TraceEvent[];
    };
    const threadOf = (e: TraceEvent) => `${e.pid}:${e.tid}`;
    const mains = new Set(
      traceEvents
        .filter((e) => e.name === 'thread_name' && e.args?.name === 'CrRendererMain')
        .map(threadOf),
    );
    const cpu = traceEvents
      .filter((e) => e.ph === 'X' && e.name.endsWith('RunTask') && mains.has(threadOf(e)))
      .flatMap((e) => (e.tdur === undefined ? [] : [e.tdur / 1000]));
    // 브라우저가 바뀌어 기록 이름이 달라지면 조용히 통과하지 않게 한다
    if (!cpu.length) throw new Error('메인 스레드 작업 기록이 없다(추적 기록의 이름을 확인)');
    return cpu.reduce((a, b) => Math.max(a, b), 0);
  };
}
