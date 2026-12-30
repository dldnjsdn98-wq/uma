import { expect, test, type Locator } from '@playwright/test';

/** 토스트가 열린 드로어(아래 버튼 줄 포함)를 가리지 않는다. 폰에서는 아래 시트를 피해 위로 간다 */
const overlap = async (a: Locator, b: Locator) => {
  const [x, y] = [await a.boundingBox(), await b.boundingBox()];
  if (!x || !y) throw new Error('보이지 않음');
  return x.x < y.x + y.width && y.x < x.x + x.width && x.y < y.y + y.height && y.y < x.y + x.height;
};

test('저장 토스트가 다시 연 편집기 드로어를 가리지 않는다 @phone', async ({ page }) => {
  await page.goto('./#/guides/scenario');
  const add = page.getByRole('button', { name: '기믹 추가' }).first();
  const name = page.getByTestId('gimmick-editor').getByRole('textbox').first();
  const drawer = page.locator('.uma-drawer');
  const toast = page.locator('.uma-toast');

  await add.click();
  await name.fill('여름 합숙 대비');
  await drawer.getByRole('button', { name: '저장' }).click();
  await expect(toast).toContainText('저장했어요');
  await expect(drawer).toHaveCount(0);

  // 토스트가 떠 있는 동안 편집기를 다시 연다 → 토스트가 비켜 선다
  await add.click();
  await expect(drawer).toBeVisible();
  await expect.poll(() => overlap(toast, drawer)).toBe(false);

  // 드로어를 닫으면 제자리로 돌아온다
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(page.locator('.uma-toaster')).not.toHaveAttribute('style', /\d/);
});
