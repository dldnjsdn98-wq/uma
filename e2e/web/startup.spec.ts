import { expect, test } from '@playwright/test';

/** 저장소를 열 수 없으면(사생활 보호 모드 등) 흰 화면 대신 안내를 보여 준다 @phone */
test('저장소가 막혀 시작하지 못하면 안내와 다시 시도를 보여 준다 @phone', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw new DOMException('저장소 차단', 'SecurityError');
      },
    });
  });
  await page.goto('./');
  await expect(page.getByText('브라우저 저장소를 열 수 없어요', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '다시 시도' })).toBeVisible();
});
