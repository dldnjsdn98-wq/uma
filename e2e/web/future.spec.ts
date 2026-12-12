import { expect, test, type Page } from '@playwright/test';

/** 미래시 요약의 '최종 잔액'(쥬얼) 숫자 */
const finalJewels = async (page: Page): Promise<number> => {
  const value = page
    .locator('.uma-stat')
    .filter({ has: page.locator('.uma-stat__label', { hasText: '최종 잔액' }) })
    .locator('.uma-stat__value');
  const text = (await value.textContent()) ?? '';
  return Number(text.replace(/[^\d-]/g, ''));
};

test.describe('미래시', () => {
  test('보유 재화를 위 줄에서 바로 고치면 즉시 다시 계산되고, 새로고침해도 남는다', async ({
    page,
  }) => {
    await page.goto('./#/future/plan');
    const bar = page.getByTestId('future-holdings');
    await expect(bar).toBeVisible();
    await expect(page.locator('.uma-stat__label', { hasText: '최종 잔액' })).toBeVisible();
    const before = await finalJewels(page);

    await page.getByTestId('future-hold-jewels').fill('123456');
    await expect.poll(() => finalJewels(page)).toBe(before + 123456);

    await page.getByTestId('future-hold-charTickets').fill('17');
    await expect(page.getByTestId('future-hold-charTickets')).toHaveValue('17');

    await page.reload();
    await expect(page.getByTestId('future-hold-jewels')).toHaveValue('123456');
    await expect.poll(() => finalJewels(page)).toBe(before + 123456);
  });

  test('구매 계획: 데일리 쥬얼팩을 넣으면 최종 잔액이 늘고, 지우면 돌아온다', async ({ page }) => {
    await page.goto('./#/future/plan');
    await expect(page.getByTestId('future-holdings')).toBeVisible();
    const before = await finalJewels(page);

    await page.getByTestId('future-open-state').click();
    const editor = page.getByTestId('future-purchases');
    await editor.getByRole('combobox', { name: '패키지' }).selectOption({ label: '데일리 쥬얼팩' });
    await page.getByTestId('purchase-add').click();
    await expect(page.getByTestId('future-open-state')).toHaveText(/구매 계획 1건/);
    await expect.poll(() => finalJewels(page)).toBeGreaterThan(before);

    await editor.getByRole('button', { name: '구매 일정 지우기' }).click();
    await expect.poll(() => finalJewels(page)).toBe(before);
  });

  test('구매 계획: 줄을 눌러 고치면 같은 줄이 바뀐다', async ({ page }) => {
    await page.goto('./#/future/plan');
    await expect(page.getByTestId('future-holdings')).toBeVisible();
    await page.getByTestId('future-open-state').click();
    const editor = page.getByTestId('future-purchases');
    await editor.getByRole('combobox', { name: '패키지' }).selectOption({ label: '데일리 쥬얼팩' });
    await page.getByTestId('purchase-add').click();
    await expect.poll(() => finalJewels(page)).toBeGreaterThan(0);
    const repeat = await finalJewels(page);

    await editor.getByRole('row').filter({ hasText: '데일리 쥬얼팩' }).click();
    await expect(page.getByTestId('purchase-add')).toHaveText(/저장/);
    await page.getByTestId('purchase-count').fill('1');
    await page.getByTestId('purchase-add').click();
    await expect(page.getByTestId('purchase-add')).toHaveText(/추가/);
    await expect(page.getByTestId('future-open-state')).toHaveText(/구매 계획 1건/);
    await expect.poll(() => finalJewels(page)).toBeLessThan(repeat);
  });

  test('픽업을 열면 대상 카드 이미지가 보인다', async ({ page }) => {
    await page.goto('./#/future/plan');
    await page.getByTestId('future-banner-row').first().click();
    const pickup = page.getByTestId('future-pickup');
    await expect(pickup).toBeVisible();
    await expect(pickup.locator('img').first()).toBeVisible();
  });
});
