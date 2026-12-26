import { expect, test, type Locator, type Page } from '@playwright/test';
import { saveNewGoal } from '../helpers.ts';

/**
 * 화면 키보드가 떠도 검색 결과가 네 줄은 보이는지 본다(D135).
 * 안드로이드 앱은 키보드가 뜨면 WebView 높이가 줄어드므로, 칸에 들어간 뒤 창 높이를 줄여 흉내 낸다.
 */
const DEVICES = {
  '폰 세로': { width: 390, height: 844, withKeyboard: 510 },
  '태블릿 세로': { width: 725, height: 1158, withKeyboard: 760 },
  '태블릿 가로': { width: 1158, height: 725, withKeyboard: 350 },
} as const;

const SCREENS: Record<string, (page: Page) => Promise<Locator>> = {
  '주자 고치기 > 습득 스킬': async (page) => {
    await page.goto('./#/goal');
    await saveNewGoal(page, 'cm40');
    await page.goto('./#/runners');
    await page.getByRole('button', { name: '주자 추가' }).first().click();
    return page.getByTestId('runner-editor').getByRole('combobox', { name: '스킬 검색' });
  },
  '스킬 구입 > 스킬 추가': async (page) => {
    await page.goto('./#/skill-budget');
    return page.getByRole('combobox', { name: '추가할 스킬' });
  },
};

/** 온전히 보이는(잘리거나 다른 것에 가리지 않은) 결과 줄 수 */
const visibleRows = (page: Page) =>
  page.getByRole('option').evaluateAll(
    (rows) =>
      rows.filter((row) => {
        const { left, right, top, bottom } = row.getBoundingClientRect();
        const x = (left + right) / 2;
        return [top + 2, bottom - 2].every((y) => row.contains(document.elementFromPoint(x, y)));
      }).length,
  );

for (const [device, { width, height, withKeyboard }] of Object.entries(DEVICES))
  test.describe(device, () => {
    test.use({ viewport: { width, height }, isMobile: true, hasTouch: true, actionTimeout: 8_000 });

    for (const [name, open] of Object.entries(SCREENS))
      test(`${name}: 키보드가 떠도 결과가 네 줄 보인다`, async ({ page }) => {
        const input = await open(page);
        await input.tap();
        await expect(page.getByRole('listbox')).toBeVisible();
        await page.setViewportSize({ width, height: withKeyboard });
        await expect.poll(() => visibleRows(page)).toBeGreaterThanOrEqual(4);
        await expect(input).toBeInViewport({ ratio: 1 });
      });
  });

test('마우스를 쓰는 기기에서는 창이 낮아져도 화면을 움직이지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 1158, height: 725 });
  const input = await SCREENS['스킬 구입 > 스킬 추가']!(page);
  await input.click();
  const list = page.getByRole('listbox');
  await expect(list).toBeVisible();
  await page.setViewportSize({ width: 1158, height: 600 });
  // 크기가 바뀐 뒤의 그리기가 끝나기를 기다린다
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 100))));
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(await list.evaluate((el) => el.style.maxHeight)).toBe('');
});

test.describe('초점이 남은 칸을 다시 누르기(D172)', () => {
  const { width, height, withKeyboard } = DEVICES['태블릿 가로'];
  test.use({ viewport: { width, height }, isMobile: true, hasTouch: true });

  test('고른 뒤에는 닫힌 채 있고, 키보드를 닫았다가 칸을 다시 누르면 열린다', async ({ page }) => {
    const input = await SCREENS['스킬 구입 > 스킬 추가']!(page);
    const list = page.getByRole('listbox');
    await input.tap();
    await page.setViewportSize({ width, height: withKeyboard });
    await page.getByRole('option').first().tap();
    await expect(list).toBeHidden();
    await expect(input).toBeFocused();
    await page.setViewportSize({ width, height }); // 키보드만 닫는다
    await page.waitForTimeout(300); // 늦게라도 다시 열리지 않는다
    await expect(list).toBeHidden();

    await input.tap();
    await expect(list).toBeVisible();
    await page.setViewportSize({ width, height: withKeyboard });
    await expect.poll(() => visibleRows(page)).toBeGreaterThanOrEqual(4);
  });
});
