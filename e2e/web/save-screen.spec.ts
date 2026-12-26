import { expect, test, type Page } from '@playwright/test';
import { savedScreens, shareCanvas } from '../helpers.ts';

/** 지금부터 앱 밖으로 나가는 요청(다른 주소, GET이 아닌 것)을 모은다 */
function watchOutside(page: Page): string[] {
  const outside: string[] = [];
  const home = new URL(page.url()).origin;
  page.on('request', (r) => {
    const u = new URL(r.url());
    const local = u.origin === home || ['blob:', 'data:'].includes(u.protocol);
    if (!local || r.method() !== 'GET') outside.push(`${r.method()} ${r.url()}`);
  });
  return outside;
}

test('가져오기: 누를 때만 지금 화면 한 장이 보관함에 남고, 기기 밖으로 나가지 않는다', async ({
  page,
}) => {
  await shareCanvas(page);
  await page.goto('./#/import/live');
  const outside = watchOutside(page);
  await page.getByRole('button', { name: '화면 공유' }).click();
  await expect(page.getByText(/^[1-9]\d*프레임/)).toBeVisible({ timeout: 30_000 });
  expect(await savedScreens(page)).toEqual([]);
  await page.getByRole('button', { name: '지금 화면 저장', exact: true }).click();
  await expect(page.getByText('보관함에 저장했어요')).toBeVisible();
  expect(await savedScreens(page)).toMatchObject([
    { source: 'capture', name: '게임 화면', width: 720, height: 1280 },
  ]);
  expect(outside).toEqual([]);
  // 연결을 끊으면 단추도 없다
  await page.getByRole('button', { name: '연결 해제' }).click();
  await expect(page.getByRole('button', { name: '지금 화면 저장', exact: true })).toHaveCount(0);
  await page.goto('./#/screens');
  await expect(page.getByRole('img', { name: '게임 화면' })).toBeVisible();
});
