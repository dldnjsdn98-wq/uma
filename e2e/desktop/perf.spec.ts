import { expect, test } from '@playwright/test';
import { launchApp } from './app.ts';

/** T18 성능 측정(데스크톱): 실행 → 첫 창 → 첫 화면 제목. 기준은 넉넉한 회귀 경보선. */
test('시작 시간(데스크톱): 실행부터 첫 화면 제목까지', async () => {
  const t0 = Date.now();
  const app = await launchApp();
  try {
    const win = await app.firstWindow();
    const windowMs = Date.now() - t0;
    // expect는 100 → 250 → 500ms 간격으로 확인해 최대 0.5초 늦게 잡는다. 그려진 프레임에서 시각을 바로 읽는다
    const shown = await win.waitForFunction(
      () =>
        document.querySelector('h1')?.checkVisibility() &&
        performance.timeOrigin + performance.now(),
      null,
      { polling: 'raf' },
    );
    const ms = Math.round(Number(await shown.jsonValue()) - t0);
    await expect(win.getByRole('heading', { level: 1 })).toBeVisible();
    for (const [name, v] of [
      ['첫 창', windowMs],
      ['첫 화면 제목', ms],
    ] as const) {
      test.info().annotations.push({ type: 'perf', description: `${name}: ${v}ms` });
    }
    expect(ms).toBeLessThan(10_000);
  } finally {
    await app.close();
  }
});
