import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { chooseFiles } from '../helpers.ts';

/** 실기기 재획득 캡처(폴드 접은 화면) 세 장을 2초씩 이은 영상: 재획득 인자 2의 위·아래, 기존 인자의 아래 */
const VIDEO = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../fixtures/capture/fold/reroll-scroll.webm',
);

test('재획득 화면 녹화: 회차마다 읽은 줄을 보이고, 보내면 비교 화면에 나온다', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('./#/import/live');
  await chooseFiles(page, () => page.getByRole('button', { name: '녹화 영상' }).click(), VIDEO);
  await expect(page.getByText('영상을 끝까지 읽었어요')).toBeVisible({ timeout: 200_000 });

  // 끝까지 본 회차만 다 읽음이고 기본으로 골라져 있다
  await expect(page.getByRole('checkbox', { name: '재획득 2' })).toBeChecked();
  await expect(page.getByText('다 읽음 · 16줄')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: '기존 인자' })).not.toBeChecked();
  await expect(page.getByText('덜 읽음 · 8/17줄')).toBeVisible();

  // 줄을 펼쳐도 칸 폭에 맞춰 놓인다(D158): 옆 스크롤이 없고, 확인 필요 줄의 이름도 여덟 자쯤 보인다
  const toggle = page.getByRole('button', { name: '재획득 2 줄 보기' });
  await toggle.click();
  const names = page.getByRole('textbox', { name: '인자 이름' });
  await expect(names).toHaveCount(16);
  const narrowest = () =>
    names.evaluateAll((all) => Math.min(...all.map((e) => e.getBoundingClientRect().width)));
  const before = page.viewportSize()!;
  // 왼쪽 메뉴의 폭 전환 도중에 재면 중간값이 나온다: 전환을 끄고, 이어서 잰 두 값이 같아진 뒤에 본다
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [360, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    let last = NaN;
    await expect
      .poll(
        async () => {
          const now = await narrowest();
          const settled = now === last;
          last = now;
          return settled;
        },
        { intervals: [100] },
      )
      .toBe(true);
    expect(last, `${width}px`).toBeGreaterThanOrEqual(130);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(over, `${width}px`).toBeLessThanOrEqual(0);
    // 펼치기 단추는 회차 이름과 같은 줄에 남는다
    const button = (await toggle.boundingBox())!;
    const box = (await page.getByRole('checkbox', { name: '재획득 2' }).boundingBox())!;
    expect(button.y, `${width}px`).toBeLessThan(box.y + box.height);
  }
  await page.setViewportSize(before);
  await page.emulateMedia({ reducedMotion: null });
  await toggle.click();

  await page.getByRole('checkbox', { name: '기존 인자' }).check();
  await page.getByRole('button', { name: '2개 회차 보내기' }).click();
  await page.getByRole('button', { name: '비교 보기' }).click();
  await expect(page).toHaveURL(/#\/factors\/reroll\/rr/);
  const main = page.getByRole('main');
  // 넘어오면 추천 자리가 바로 보인다. 끝까지 읽은 회차가 하나뿐이라 까닭과 단추만 있다
  const pick = main.getByRole('region', { name: '회차 추천' });
  await expect(pick).toBeInViewport({ ratio: 1 });
  await expect(pick.getByRole('button', { name: '기존 인자 열기' })).toBeVisible();
  const round2 = main.getByRole('row').filter({ hasText: '재획득 2' });
  await expect(round2).toContainText('16종');
  await expect(round2).not.toContainText('덜 읽음');
  await expect(main.getByRole('row').filter({ hasText: '8종' })).toContainText('덜 읽음');
  await main.getByRole('button', { name: '인자별로 보기' }).click();
  await expect(main.getByText('활로를 뚫는다!').first()).toBeVisible();
  await expect(main.getByText('퍼펙트 크라운').first()).toBeVisible();
});
