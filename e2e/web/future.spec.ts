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

    // 값이 있으면 보유 줄은 한 줄로 접혀 있다
    await page.reload();
    const line = page.getByTestId('future-holdings-line').getByRole('button').first();
    await expect(line).toHaveText(/쥬얼 123,456, 육성마 티켓 17/);
    await line.click();
    await expect(page.getByTestId('future-hold-jewels')).toHaveValue('123456');
    await expect.poll(() => finalJewels(page)).toBe(before + 123456);
  });

  test('첫 줄에 다음 픽업까지 몇 연인지 보인다 @phone', async ({ page }) => {
    await page.goto('./#/future');
    const next = page.getByTestId('future-next').locator('.uma-page-header__title');
    await expect(next).toBeInViewport();
    const pulls = async () => Number(((await next.textContent()) ?? '').replace(/\D/g, ''));
    const before = await pulls();
    await page.getByTestId('future-hold-jewels').fill('15000');
    await expect.poll(pulls).toBe(before + 100);
  });

  test('구매 계획: 데일리 쥬얼팩을 넣으면 최종 잔액이 늘고, 지우면 돌아온다', async ({ page }) => {
    await page.goto('./#/future/plan');
    await expect(page.getByTestId('future-holdings')).toBeVisible();
    const before = await finalJewels(page);

    await page.getByTestId('future-open-state').getByRole('button').click();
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
    await page.getByTestId('future-open-state').getByRole('button').click();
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

  test('수입 항목을 고치면 기간 수입이 바뀌고, 내가 바꾼 항목에서 되돌린다', async ({ page }) => {
    await page.goto('./#/future/income');
    // 기본 30일에는 날짜가 정해진 보상이 없는 때가 있다(2026-12-30부터). 그 보상이 언제나 드는 180일로 본다
    const to = new Date(await page.getByTestId('income-from').inputValue());
    to.setUTCDate(to.getUTCDate() + 179);
    await page.getByTestId('income-to').fill(to.toISOString().slice(0, 10));
    const table = page.getByRole('table', { name: '기간 수입' });
    const total = table.getByRole('row').filter({ hasText: '총합' });
    await expect(table.getByRole('row').filter({ hasText: '시나리오, 로그인 보상' })).toBeVisible();
    const before = await total.textContent();

    // 날짜가 정해진 수입원(일일 미션 같은 매일 규칙이 아닌 것)을 연다
    await table.getByRole('row').filter({ hasText: '시나리오, 로그인 보상' }).click();
    const detail = page.getByRole('dialog');
    await detail.getByRole('table').getByRole('row').nth(1).click();
    const editor = page.getByRole('dialog').last();
    await editor.getByLabel('쥬얼', { exact: true }).fill('99999');
    await editor.getByRole('button', { name: '저장' }).click();
    // 고치기 드로어는 저장하면 닫히고, 수입원 상세 드로어를 닫는다
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => total.textContent()).not.toBe(before);

    await page.getByTestId('future-open-state').getByRole('button').click();
    const panel = page.getByRole('button', { name: /내가 바꾼 항목 1/ });
    await panel.click();
    await page.getByRole('button', { name: '되돌리기' }).first().click();
    await expect(page.getByRole('button', { name: /내가 바꾼 항목 0/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect.poll(() => total.textContent()).toBe(before);
  });
});
