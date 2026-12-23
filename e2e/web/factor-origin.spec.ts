import { expect, test, type Page } from '@playwright/test';

/** 텍스트로 인자를 넣어 개체를 저장한다 */
async function addIndividual(page: Page, name: string, factors: string[]) {
  await page.goto('./#/factors/new');
  await page.getByRole('textbox', { name: '개체 이름' }).fill(name);
  await page.getByRole('button', { name: '텍스트로 추가' }).click();
  await page
    .getByRole('textbox', { name: '텍스트로 추가' })
    .fill(factors.map((f) => `${f} 2`).join('\n'));
  await page.getByRole('button', { name: '추가', exact: true }).click();
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page).toHaveURL(/#\/factors\/f/);
}

test('키운 정보를 넣으면 흰 인자의 출처와 본육성 겹침이 나오고, 새로고침해도 남는다(FAC-12) @phone', async ({
  page,
}) => {
  await addIndividual(page, '조부모 후보', ['템포 업']);
  await addIndividual(page, '부모 후보', [
    '스피드',
    '뒷심',
    '속박',
    '템포 업',
    '앞장서기',
    '아오하루 점화・속',
  ]);
  await expect(page.getByRole('group', { name: '출처' })).toBeHidden();

  await page.getByRole('button', { name: '키운 정보 넣기' }).click();
  const dialog = page.getByRole('dialog', { name: '키운 정보' });
  await dialog.getByLabel('시나리오').selectOption('aoharu');
  await dialog.getByRole('button', { name: '육성마: 고르기' }).click();
  await dialog.getByRole('combobox', { name: '육성마' }).fill('스페셜 위크 스페셜 드리머');
  await dialog.getByRole('listbox').getByRole('option').first().click();
  await dialog.getByRole('button', { name: '서포트 1: 고르기' }).click();
  await dialog.getByRole('combobox', { name: '서포트 1' }).fill('메지로 도베르 푹신');
  await dialog.getByRole('listbox').getByRole('option').first().click();
  await dialog.getByRole('button', { name: '부모 1: 고르기' }).click();
  await dialog.getByRole('option', { name: '조부모 후보' }).click();
  await dialog.getByRole('button', { name: '저장', exact: true }).click();
  await expect(dialog).toBeHidden();

  const check = async () => {
    const origins = page.getByRole('group', { name: '출처' });
    for (const name of [/^편성/, /^육성마/, /^시나리오/, /^부모 계승/, /^모름/])
      await expect(origins.getByRole('button', { name })).toBeVisible();
    const row = page.getByRole('table', { name: '본육성과 겹침' }).getByRole('row');
    await expect(row.filter({ hasText: '템포 업' })).toContainText('겹침');
    await expect(row.filter({ hasText: '템포 업' })).toContainText('조부모 후보(계승)');
  };
  await check();
  await page.reload();
  await check();

  // 어느 카드에서 왔는지는 칩을 눌러 글자로 본다
  await page.getByRole('button', { name: /^속박/ }).click();
  await expect(page.getByText(/출처: 메지로 도베르\(힌트\)/)).toBeVisible();
});
