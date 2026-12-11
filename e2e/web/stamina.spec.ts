import { expect, test } from '@playwright/test';

test('목표에서 온존 계산을 열고 스탯을 바꾸면 판정이 바뀐다', async ({ page }) => {
  await page.goto('./#/goal');
  await page.getByRole('button', { name: '새 목표' }).first().click();
  const dialog = page.getByRole('dialog', { name: '새 목표' });
  await dialog.getByLabel('대회').selectOption('cm43'); // 나카야마 2500
  await dialog.getByRole('button', { name: '저장' }).click();
  await page.getByRole('button', { name: '온존 계산 열기' }).click();

  await expect(page.getByRole('heading', { level: 1, name: '온존 계산' })).toBeVisible();
  // 목표 값이 채워진다(대회·기준 스태미나)
  await expect(page.getByLabel('대회')).toHaveValue('cm43');
  await expect(page.getByLabel('스태미나', { exact: true })).toHaveValue('850');
  const verdict = page.getByTestId('stamina-verdict');
  await expect(verdict).toContainText('스태미나 부족');

  await page.getByLabel('스태미나', { exact: true }).fill('1800');
  await page.getByLabel('근성').fill('1200');
  await expect(verdict).not.toContainText('스태미나 부족');
  await expect(page.getByTestId('stamina-result')).toContainText('온존 라인과 차이');
});
