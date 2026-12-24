import { expect, test, type Page } from '@playwright/test';
import { saveIndividual, saveNewGoal, storedRecord } from '../helpers.ts';

async function addIndividual(page: Page, name: string, factors: string[]) {
  await page.goto('./#/factors/new');
  await saveIndividual(page, name, factors);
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

test('겹침 표에서 인자작에서 뺄 스킬을 고르고, 도움이 안 되는 스킬은 켜야 보인다(FAC-12) @phone', async ({
  page,
}) => {
  await page.goto('./#/goal');
  await saveNewGoal(page, 'cm39');
  await addIndividual(page, '조부모 후보', [
    '템포 업',
    '코너 달인○',
    '단거리 직선○',
    '단거리 코너○',
  ]);
  await addIndividual(page, '부모 후보', ['템포 업', '코너 달인○', '단거리 직선○', '단거리 코너○']);
  await page.getByRole('button', { name: '키운 정보 넣기' }).click();
  const dialog = page.getByRole('dialog', { name: '키운 정보' });
  await dialog.getByRole('button', { name: '부모 1: 고르기' }).click();
  await dialog.getByRole('option', { name: '조부모 후보' }).click();
  await dialog.getByRole('button', { name: '저장', exact: true }).click();
  await expect(dialog).toBeHidden();

  const toggle = page.getByRole('switch', { name: /도움이 안 되는 스킬 \d+개 보기/ });
  const table = page.getByRole('table', { name: '본육성과 겹침' });
  await expect(toggle).not.toBeChecked();
  await expect(table.getByText('단거리 직선○')).toBeHidden();
  await toggle.click();
  await expect(table.getByText('단거리 직선○')).toBeVisible();

  await table.getByRole('button', { name: '단거리 직선○ 인자작에서 빼기' }).click();
  const undo = page.getByRole('button', { name: '되돌리기' });
  // 앞의 저장 알림들이 사라져야 나온다
  await expect(undo).toBeVisible({ timeout: 15_000 });
  const include = table.getByRole('button', { name: '단거리 직선○ 인자작에 다시 넣기' });
  await expect(include).toBeVisible();
  // 뺀 스킬은 도움이 안 돼도 숨기지 않고, 새로고침해도 남는다
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect
    .poll(async () =>
      JSON.stringify([
        await storedRecord(page, 'deck.state'),
        await storedRecord(page, 'factors.prefs'),
      ]),
    )
    .toMatch(/"factorExcluded":\{"[^}]+\["\d+"\].*"showUnneeded":false/);
  await page.reload();
  await expect(include).toBeVisible();
  await include.click();
  await undo.click();
  await expect(include).toBeVisible();
  // 폰에서도, 옆 칸이 생기는 폭(D174)에서도 표가 옆으로 넘치지 않는다
  const phone = page.viewportSize()!.width <= 640;
  for (const width of phone ? [360] : [901, 1024, 1040, 1100, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    // 새 폭이 적용된 뒤에 잰다
    await page.waitForFunction((w) => innerWidth === w, width);
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
    expect(
      await table.evaluate((t) => t.scrollWidth - t.parentElement!.clientWidth),
      `폭 ${width}`,
    ).toBeLessThanOrEqual(0);
  }
});

test('겹침 표에서 뺀 ○ 스킬은 같은 계열의 ◎까지 덱의 대상에서 빠지고, 덱 화면에서 다시 넣으면 원래대로다(FAC-12) @phone', async ({
  page,
}) => {
  const name = '마일 코너○';
  /** 공략이 없는 대회라 덱은 같은 계열의 ◎를 핵심 대상으로 삼는다 */
  const upper = '마일 코너◎';
  await page.goto('./#/goal');
  await saveNewGoal(page, 'cm42');
  await addIndividual(page, '조부모 후보', [name]);
  await addIndividual(page, '부모 후보', [name]);
  const individual = page.url();
  await page.getByRole('button', { name: '키운 정보 넣기' }).click();
  const dialog = page.getByRole('dialog', { name: '키운 정보' });
  await dialog.getByRole('button', { name: '부모 1: 고르기' }).click();
  await dialog.getByRole('option', { name: '조부모 후보' }).click();
  await dialog.getByRole('button', { name: '저장', exact: true }).click();
  await expect(dialog).toBeHidden();

  /** 덱의 목표 스킬(카드별 목록과 못 얻는 목록)에 이 스킬이 있는지 */
  const main = page.locator('main');
  const openDeck = async () => {
    await page.goto('./#/deck');
    await main.getByRole('button', { name: '카드별 목표 스킬' }).click();
    await main.getByRole('button', { name: /^못 얻는 목표 스킬/ }).click();
  };
  const target = main.getByText(upper, { exact: true });
  await openDeck();
  await expect(target.first()).toBeVisible();

  await page.goto(individual);
  await page.getByRole('button', { name: `${name} 인자작에서 빼기` }).click();
  await expect(page.getByRole('button', { name: `${name} 인자작에 다시 넣기` })).toBeVisible();

  await openDeck();
  const excluded = main.getByRole('button', { name: '뺀 스킬 1개' });
  await expect(excluded).toBeVisible();
  await expect(target).toHaveCount(0);
  await excluded.click();
  await main.getByRole('button', { name: `${name} 다시 넣기` }).click();
  await expect(excluded).toBeHidden();
  await expect(target.first()).toBeVisible();

  await page.goto(individual);
  await expect(page.getByRole('button', { name: `${name} 인자작에서 빼기` })).toBeVisible();
});
