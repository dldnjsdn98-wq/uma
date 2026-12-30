import { expect, test, type ElectronApplication } from '@playwright/test';
import { savedScreens, shareCanvas } from '../helpers.ts';
import { launchApp } from './app.ts';

let app: ElectronApplication;

test.beforeAll(async () => {
  app = await launchApp();
});

test.afterAll(async () => {
  await app?.close();
});

test('육성 도우미: 실시간 줄에서 누를 때만 지금 화면을 보관함에 남긴다', async () => {
  test.setTimeout(120_000);
  const win = await app.firstWindow();
  await expect(win.getByRole('heading', { level: 1 })).toBeVisible();
  let found = 0;
  for (let i = 0; i < 3 && !found; i++)
    found = await win.evaluate(async () => (await window.umaDesktop!.capture.listSources()).length);
  test.skip(!found, '이 환경은 캡처할 창·화면이 없다');
  // 창은 앱에서 고르고, 그 창의 그림만 합성 그림으로 바꾼다
  await shareCanvas(win, 'now');
  await win.evaluate(() => (location.hash = '#/training'));
  // 가상 화면에서는 창 목록이 가끔 빈다(capture.spec.ts): 비면 닫고 다시 연다
  await expect(async () => {
    await win.keyboard.press('Escape');
    await win.getByRole('button', { name: '게임 화면 연결' }).click({ timeout: 2_000 });
    await win.getByRole('dialog').getByRole('listitem').first().click({ timeout: 15_000 });
  }).toPass({ timeout: 60_000 });
  await expect(win.getByText('인식 중', { exact: true })).toBeVisible({ timeout: 60_000 });
  expect(await savedScreens(win)).toEqual([]);
  await win.getByRole('button', { name: '지금 화면 저장', exact: true }).click();
  await expect(win.getByText('보관함에 저장했어요')).toBeVisible();
  expect(await savedScreens(win)).toMatchObject([{ source: 'capture', width: 720, height: 1280 }]);
});
