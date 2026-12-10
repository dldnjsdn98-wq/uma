import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const FIXTURE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../fixtures/vision/collection-cards-6.png',
);

test('가져오기 진입 화면: 세 가지 방법', async ({ page }) => {
  await page.goto('./#/import');
  await expect(page.getByRole('heading', { name: '가져오기' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: '사진' })).toBeEnabled();
  await expect(page.getByRole('listitem').filter({ hasText: '게임 화면' })).toBeDisabled();
});

test('사진 대조: 후보를 찾고, 사진을 빼면 그 결과만 지운다', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('./#/import/photo');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '사진 추가' }).click();
  await (await chooser).setFiles(FIXTURE);
  await expect(page.getByRole('option', { name: /collection-cards-6/ })).toBeVisible();
  await page.getByRole('button', { name: '대조', exact: true }).click();
  await expect(page.locator('.import-status')).toContainText('후보', { timeout: 170_000 });
  await expect(page.getByRole('checkbox')).toHaveCount(6);
  // 기본은 선택 안 됨
  await expect(page.getByRole('button', { name: '반영' })).toBeDisabled();
  await page.getByRole('button', { name: '전체 선택' }).click();
  await expect(page.getByRole('button', { name: '6개 반영' })).toBeEnabled();
  await page.getByRole('button', { name: '사진 빼기 1' }).click();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
});

test('두 번째 실행부터 템플릿(.bin)을 다시 받지 않는다(새로고침 포함)', async ({ page }) => {
  test.setTimeout(240_000);
  const bins: string[] = [];
  page.on('request', (r) => r.url().endsWith('.bin') && bins.push(r.url()));
  const runOnce = async () => {
    await page.goto('./#/import/photo');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: '사진 추가' }).click();
    await (await chooser).setFiles(FIXTURE);
    await page.getByRole('button', { name: '대조', exact: true }).click();
    await expect(page.locator('.import-status')).toContainText('후보', { timeout: 110_000 });
  };
  await runOnce();
  expect(bins.filter((u) => u.includes('orb-cards'))).toHaveLength(1);
  await page.reload();
  await runOnce();
  expect(bins.filter((u) => u.includes('orb-cards'))).toHaveLength(1);
});
