import { expect, test } from '@playwright/test';

/** 홈(UI/UX 점검 #03): 처음 켜면 홈이 뜨고, 다음 할 일에서 목표를 정하러 간다 @phone */
test('처음 켜면 홈: 현재 목표·다음 할 일·다가오는 일정, 할 일에서 목표 정하기로 간다 @phone', async ({
  page,
}) => {
  await page.goto('./');
  await expect(page).toHaveURL(/#\/home$/);
  await expect(page.getByRole('heading', { level: 1, name: '홈' })).toBeVisible();
  const goal = page.getByRole('list', { name: '현재 목표' });
  await expect(goal).toContainText('목표가 아직 없어요');
  const todos = page.getByRole('list', { name: '다음 할 일' });
  await expect(todos.getByRole('link', { name: '보유 등록하기' })).toBeVisible();
  await expect(page.getByRole('list', { name: '다가오는 일정' }).getByRole('link')).not.toHaveCount(
    0,
  );

  await goal.getByRole('link', { name: /목표 정하기/ }).click();
  await expect(page.getByRole('dialog', { name: '새 목표' })).toBeVisible();
});

test('목표 대회가 끝났으면 첫 할 일은 목표 바꾸기, 끝난 목표의 덱은 권하지 않는다 @phone', async ({
  page,
}) => {
  await page.goto('./#/goal?new=1');
  const dialog = page.getByRole('dialog', { name: '새 목표' });
  await dialog.getByLabel('대회').selectOption('cm39'); // 2026-11-19에 끝난 대회
  await dialog.getByLabel('이름').fill('한신');
  await dialog.getByRole('button', { name: '저장' }).click();
  await expect(dialog).toHaveCount(0);

  await page.goto('./#/home');
  const todos = page.getByRole('list', { name: '다음 할 일' }).getByRole('link');
  await expect(todos.first()).toHaveText('다음 대회로 목표 바꾸기');
  await expect(todos.filter({ hasText: '본육성 덱 짜기' })).toHaveCount(0);
  await todos.first().click();
  await expect(page.getByRole('dialog', { name: '새 목표' })).toBeVisible();
});
