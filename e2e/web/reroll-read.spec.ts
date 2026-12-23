import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { chooseFiles } from '../helpers.ts';

/** 실기기 재획득 캡처(폴드 접은 화면) 세 장을 2초씩 이은 영상: 재획득 인자 2의 위·아래, 기존 인자의 아래 */
const VIDEO = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../fixtures/capture/fold/reroll-scroll.webm',
);

test('재획득 화면 녹화: 회차마다 읽은 줄을 보이고, 보내면 비교 화면에 나온다', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('./#/import/live');
  await chooseFiles(page, () => page.getByRole('button', { name: '녹화 영상' }).click(), VIDEO);
  await expect(page.getByText('영상을 끝까지 읽었어요')).toBeVisible({ timeout: 200_000 });

  // 끝까지 본 회차만 다 읽음이고 기본으로 골라져 있다
  await expect(page.getByRole('checkbox', { name: '재획득 인자 2' })).toBeChecked();
  await expect(page.getByText('다 읽음 · 16줄')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: '기존 인자' })).not.toBeChecked();
  await expect(page.getByText('덜 읽음 · 8/17줄')).toBeVisible();

  await page.getByRole('checkbox', { name: '기존 인자' }).check();
  await page.getByRole('button', { name: '2개 회차 보내기' }).click();
  await page.getByRole('button', { name: '비교 보기' }).click();
  await expect(page).toHaveURL(/#\/factors\/reroll\/rr/);
  const main = page.getByRole('main');
  const round2 = main.getByRole('row').filter({ hasText: '재획득 2' });
  await expect(round2).toContainText('16종');
  await expect(round2).not.toContainText('덜 읽음');
  await expect(main.getByRole('row').filter({ hasText: '8종' })).toContainText('덜 읽음');
  await main.getByRole('button', { name: '인자별로 보기' }).click();
  await expect(main.getByText('활로를 뚫는다!').first()).toBeVisible();
  await expect(main.getByText('퍼펙트 크라운').first()).toBeVisible();
});
