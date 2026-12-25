import { expect, test, type Locator, type Page } from '@playwright/test';

/** 숫자 칸에 글자를 한 자씩 넣고 지운다(D171). type="number"의 글자 자리는 jsdom에서 흉내 낼 수 없다 */

const FIELDS: Record<string, (page: Page) => Promise<Locator>> = {
  'Input(인자 평가의 기준)': async (page) => {
    await page.goto('./#/factors');
    await page.getByRole('main').getByRole('button', { name: '더보기' }).click();
    await page.getByRole('button', { name: '기준', exact: true }).click();
    return page.getByRole('dialog').getByRole('spinbutton').first();
  },
  'NumberField(온존 계산)': async (page) => {
    await page.goto('./#/stamina');
    return page.getByRole('spinbutton', { name: '스피드' });
  },
};

const CASES: [name: string, start: string, keys: string[], shown: string][] = [
  ['0 뒤에 숫자를 넣으면 0을 뗀다', '0', ['3'], '3'],
  ['0을 더 넣어도 하나만 남는다', '0', ['0'], '0'],
  ['0 뒤의 소수점은 그대로', '0', ['.', '5'], '0.5'],
  ['숫자 앞에 0.을 끼워 넣을 수 있다', '5', ['Home', '0', '.'], '0.5'],
  ['첫 글자만 지우고 바꿀 수 있다', '100', ['Home', 'Delete', '2'], '200'],
  ['모두 지우고 새로 넣는다', '10', ['Backspace', 'Backspace', '8'], '8'],
];

for (const [field, open] of Object.entries(FIELDS))
  test(`${field}: 앞의 0을 떼고, 한 글자씩 고치는 흐름은 지킨다`, async ({ page }) => {
    const input = await open(page);
    for (const [name, start, keys, shown] of CASES)
      await test.step(name, async () => {
        await input.fill(start);
        await input.press('End');
        for (const key of keys) await input.press(key);
        await expect(input, name).toHaveValue(shown);
      });
  });
