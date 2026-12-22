import { expect, test } from '@playwright/test';
import { saveNewGoal } from '../helpers.ts';

test('목표에서 온존 계산을 열고 스탯을 바꾸면 판정이 바뀐다', async ({ page }) => {
  await page.goto('./#/goal');
  await saveNewGoal(page, 'cm43'); // 나카야마 2500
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

test('목표가 있으면 코스와 각질을 한 번 자동으로 채우고, 판정이 입력보다 위에 있다', async ({
  page,
}) => {
  await page.goto('./#/goal');
  await page.getByRole('button', { name: '새 목표' }).first().click();
  const dialog = page.getByRole('dialog', { name: '새 목표' });
  await dialog.getByLabel('대회').selectOption('cm43');
  await dialog.getByRole('button', { name: '저장' }).click();
  await expect(page.getByTestId('goal-summary')).toBeVisible();

  await page.goto('./#/stamina');
  await expect(page.getByLabel('대회')).toHaveValue('cm43');
  await expect(page.getByLabel('각질', { exact: true })).toHaveValue('2');
  // 스탯은 사용자가 넣은 값 그대로
  await expect(page.getByLabel('스태미나', { exact: true })).toHaveValue('1000');
  const result = (await page.getByTestId('stamina-result').boundingBox())!;
  const input = (await page.getByLabel('스피드', { exact: true }).boundingBox())!;
  expect(result.y + result.height).toBeLessThan(input.y);

  // 키보드로 치는 동안 값이 바뀌지 않고, 비우고 떠나면 원래 값으로 돌아간다
  const speed = page.getByLabel('스피드', { exact: true });
  await speed.press('ControlOrMeta+a');
  await speed.pressSequentially('1850');
  await expect(speed).toHaveValue('1850');
  await speed.blur();
  await speed.fill('');
  await speed.blur();
  await expect(speed).toHaveValue('1850');

  // 접힌 설정은 바꾼 것만 요약으로 보인다
  await expect(page.getByLabel('컨디션')).toBeHidden();
  await page.getByRole('button', { name: '자세히 조정' }).click();
  await page.getByLabel('컨디션').selectOption('0');
  await page.getByRole('button', { name: '자세히 조정' }).click();
  await expect(page.getByTestId('stamina-detail-changes')).toHaveText('컨디션 보통');

  // 직접 바꾼 코스는 다시 열어도 덮지 않는다
  await page.getByLabel('경기장').selectOption('10006');
  await expect(page.getByLabel('대회')).toHaveValue('');
  await page.goto('./#/goal');
  await expect(page.getByTestId('goal-summary')).toBeVisible();
  await page.goto('./#/stamina');
  await expect(page.getByTestId('stamina-verdict')).toBeVisible();
  await expect(page.getByLabel('경기장')).toHaveValue('10006');
});

for (const [name, viewport] of [
  ['데스크톱', { width: 1440, height: 900 }],
  ['폰', { width: 390, height: 844 }],
] as const)
  test(`자세히 조정을 고치는 동안 판정이 한 줄로 따라온다(${name})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('./#/stamina');
    await expect(page.getByTestId('stamina-verdict')).toBeVisible();
    const bar = page.getByTestId('stamina-bar');
    await expect(bar).toHaveCount(0); // 접혀 있으면 없다
    await page.getByRole('button', { name: '자세히 조정' }).click();

    // 맨 아래 설정까지 내려가도 판정 한 줄이 화면 위쪽에 남는다
    await page.getByRole('switch', { name: '극한 모드' }).scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 2000);
    await expect(page.getByRole('switch', { name: '극한 모드' })).toBeInViewport();
    await expect(bar).toBeInViewport({ ratio: 1 });
    const before = await bar.textContent();
    await page.getByRole('switch', { name: '극한 모드' }).click();
    await expect(bar).not.toHaveText(before!);

    // 위 판정과 같은 내용이라 화면 낭독기에는 한 번만 읽힌다
    await expect(bar).toHaveAttribute('aria-hidden', 'true');
  });

for (const [name, options] of [
  ['데스크톱', { viewport: { width: 1440, height: 900 } }],
  ['폰 터치', { viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true }],
] as const)
  test(`목표 값 넣기가 무엇을 바꾸는지 눌러서 본다(${name})`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ ...options, baseURL });
    const page = await context.newPage();
    await page.goto('./#/goal');
    await page.getByRole('button', { name: '새 목표' }).first().click();
    const dialog = page.getByRole('dialog', { name: '새 목표' });
    await dialog.getByLabel('대회').selectOption('cm43');
    await dialog.getByRole('button', { name: '저장' }).click();
    await expect(page.getByTestId('goal-summary')).toBeVisible();

    await page.goto('./#/stamina');
    const icon = page.getByRole('button', { name: '온존 계산', exact: true });
    const tip = page.getByRole('tooltip').filter({ hasText: '기준 스태미나' });
    if ('hasTouch' in options) await icon.tap();
    else await icon.click();
    await expect(tip).toBeVisible();
    const box = (await tip.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(options.viewport.width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    await context.close();
  });
