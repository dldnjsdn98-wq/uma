import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const appDir = fileURLToPath(new URL('../../apps/desktop/', import.meta.url));
// electron은 apps/desktop의 의존성이다. 그 위치에서 실행 파일 경로를 찾는다.
const electronPath = createRequire(appDir)('electron') as unknown as string;

let app: ElectronApplication;

test.beforeAll(async () => {
  app = await electron.launch({
    executablePath: electronPath,
    args: [appDir, ...(process.env.CI ? ['--no-sandbox'] : [])],
    env: { ...process.env, ELECTRON_RENDERER_URL: '' },
  });
});

test.afterAll(async () => {
  await app?.close();
});

test('데스크톱 셸이 뜨고 메뉴 이동·새로고침 유지', async () => {
  const win = await app.firstWindow();
  // 앱 데이터가 실행 사이에 남아 마지막 화면이 열릴 수 있으므로 시작 화면을 정한다.
  await win.waitForLoadState('domcontentloaded');
  // 첫 화면으로 옮겨진 뒤에 바꾼다(그 전에 바꾸면 첫 화면 이동이 덮어씀)
  await expect(win.getByRole('heading', { level: 1 })).toBeVisible();
  await win.evaluate(() => (location.hash = '#/example'));
  await expect(win.getByRole('heading', { level: 1, name: '샘플 기능' })).toBeVisible();
  expect(await win.evaluate(() => typeof window.umaDesktop?.saveFile)).toBe('function');
  // Node API가 렌더러에 새지 않았는지(contextIsolation)
  expect(
    await win.evaluate(() => typeof (window as unknown as { require?: unknown }).require),
  ).toBe('undefined');

  await win.getByRole('banner').getByRole('link', { name: '설정' }).click();
  await expect(win.getByText('데스크톱 앱')).toBeVisible();
  await win.reload();
  await expect(win.getByRole('heading', { level: 1, name: '설정' })).toBeVisible();
  await expect
    .poll(async () =>
      app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getTitle()),
    )
    .toBe('설정 - 인자 공방');
});
