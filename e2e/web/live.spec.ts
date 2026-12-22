import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

/** 합성 보유 목록 스크롤 녹화(720×1280, tools/capture-check make-video) */
const VIDEO = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../fixtures/capture/synthetic-owned-cards.webm',
);
/** 합성 화면 전용 프로필(앱 기본 프로필은 실기기 보정값이라 합성 영상과 맞지 않는다) */
const SYNTHETIC_PROFILES = JSON.parse(
  fs.readFileSync(
    path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../fixtures/capture/synthetic-profiles.json',
    ),
    'utf8',
  ),
) as unknown;

test('녹화 영상: 보유 목록을 인식해 후보가 쌓이고, 메인 스레드가 오래 멈추지 않는다', async ({
  page,
}) => {
  test.setTimeout(240_000);
  // 메인 스레드 긴 작업(>50ms) 기록(완료 기준 3: 프레임 처리는 Worker·OffscreenCanvas)
  await page.addInitScript((profiles) => {
    (window as unknown as { __umaScreenProfiles: unknown }).__umaScreenProfiles = profiles;
    const w = window as unknown as { __long: number[] };
    w.__long = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) w.__long.push(e.duration);
    }).observe({ type: 'longtask', buffered: true });
  }, SYNTHETIC_PROFILES);
  await page.goto('./#/import/live');
  await expect(page.getByRole('heading', { name: '게임 화면에서 가져오기' })).toBeVisible();
  // 첫 화면이 다 그려진 뒤부터 잰다
  await page.evaluate(() => ((window as unknown as { __long: number[] }).__long.length = 0));
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '녹화 영상' }).click();
  await (await chooser).setFiles(VIDEO);
  await expect(page.getByText('보유 우마무스메 목록')).toBeVisible({ timeout: 60_000 });
  // 40종 중 대부분(축소 영상이라 여유를 둔다)
  await expect
    .poll(
      async () =>
        Number(
          (await page.getByRole('tab', { name: /우마무스메/ }).textContent())?.match(/\d+/)?.[0] ??
            0,
        ),
      {
        timeout: 200_000,
      },
    )
    .toBeGreaterThanOrEqual(30);
  const long = await page.evaluate(() => (window as unknown as { __long: number[] }).__long);
  test
    .info()
    .annotations.push({ type: 'longtasks', description: JSON.stringify(long.map(Math.round)) });
  // 프레임 처리 중 100ms 넘게 멈춘 적이 없다(UI 프레임 드롭 없음)
  expect(Math.max(0, ...long)).toBeLessThan(100);
  // 반영 버튼은 자동 선택된 후보 수를 보여 준다
  await expect(page.getByRole('button', { name: /개 반영/ })).toBeEnabled();
  // 빈 보유에서 시작했으니 찾은 후보가 모두 "보유에 없던" 종류다(CAP-03). 눌러서 그것만 모아 본다
  const fresh = page.getByRole('button', { name: /보유에 없던 \d+종/ });
  await expect(fresh).toHaveAttribute('aria-pressed', 'false');
  await fresh.click();
  await expect(fresh).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.import-live__row').first()).toContainText('새로');
});
