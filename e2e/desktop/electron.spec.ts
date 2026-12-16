import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = fileURLToPath(new URL('../../apps/desktop/', import.meta.url));
// electron은 apps/desktop의 의존성이다. 그 위치에서 실행 파일 경로를 찾는다.
const electronPath = createRequire(appDir)('electron') as unknown as string;

let app: ElectronApplication;

test.beforeAll(async () => {
  app = await electron.launch({
    executablePath: electronPath,
    args: [appDir, ...(process.env.CI ? ['--no-sandbox'] : [])],
    // 빈 임시 프로필: 공용 개발 프로필(~/.config/uma-gongbang-dev)에 다른 브랜치가 더 새 버전 store를 써 두면
    // 이 트리의 셸이 그 store를 열지 못해 시작에 실패한다(APK 108 검증 중 #107의 설정 v5 → #106 트리 v4)
    env: {
      ...process.env,
      ELECTRON_RENDERER_URL: '',
      UMA_DEV_BASE_DIR: mkdtempSync(join(tmpdir(), 'uma-e2e-profile-')),
    },
  });
});

test.afterAll(async () => {
  await app?.close();
});

test('데스크톱 셸이 뜨고 메뉴 이동·새로고침 유지', async () => {
  const win = await app.firstWindow();
  // 앱 데이터가 실행 사이에 남아 마지막 화면이 열릴 수 있으므로 시작 화면을 정한다.
  await win.waitForLoadState('domcontentloaded');
  // 셸이 시작할 때 '/'를 첫 기능(또는 마지막 화면)으로 바꾸는 것을 기다린 뒤 옮긴다.
  // 먼저 옮기면 그 리다이렉트가 덮어쓴다.
  await expect(win.getByRole('heading', { level: 1 })).toBeVisible();
  await win.waitForFunction(() => location.hash.length > 2);
  await win.evaluate(() => (location.hash = '#/goal'));
  await expect(win.getByRole('heading', { level: 1, name: '목표' })).toBeVisible();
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

test('배포 자원은 app://bundle/에서 읽고 데이터 JSON을 fetch한다', async () => {
  const win = await app.firstWindow();
  expect(win.url()).toMatch(/^app:\/\/bundle\//);
  const r = await win.evaluate(async () => {
    const res = await fetch('data/cards.json');
    const body: unknown = await res.json();
    return { ok: res.ok, type: res.headers.get('content-type') ?? '', hasBody: body != null };
  });
  expect(r).toEqual({ ok: true, type: expect.stringContaining('json'), hasBody: true });
  // 앱 밖 파일은 못 읽는다
  const outside = await win.evaluate(
    async () => (await fetch('app://bundle/../../package.json')).status,
  );
  expect(outside).toBe(404);
  // 설치본이 아니면 자동 업데이트 능력이 없다
  expect(await win.evaluate(() => window.umaDesktop?.packaged)).toBe(false);
  expect(await win.evaluate(() => window.umaDesktop?.appVersion)).toMatch(/^\d+\.\d+\.\d+/);
  // 빌드 때 넣은 제품 버전(루트 package.json)이 보인다(설정 > 정보, UI/UX #29)
  expect(await win.evaluate(() => window.umaDesktop?.appVersion)).not.toMatch(/^0\.0\.0/);
});

test('글꼴 라이선스는 앱 안 새 창으로 연다', async () => {
  const win = await app.firstWindow();
  await win.evaluate(() => (location.hash = '#/settings'));
  await win.getByRole('button', { name: '오픈소스 라이선스' }).click();
  const link = win.getByRole('link', { name: 'SIL Open Font License 1.1' });
  const [child] = await Promise.all([app.waitForEvent('window'), link.click()]);
  await child.waitForLoadState();
  expect(child.url()).toMatch(/^app:\/\/bundle\/assets\/SUIT-LICENSE-.*\.txt$/);
  await expect(child.locator('body')).toContainText('SIL OPEN FONT LICENSE');
  // 새 창에는 다리가 없다
  expect(await child.evaluate(() => typeof window.umaDesktop)).toBe('undefined');
  await child.close();
});

test('스크린샷 폴더에 새 PNG를 넣으면 보관함에 들어온다', async () => {
  const { mkdtemp, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'uma-e2e-shots-'));
  // 폴더 고르기 대화상자 대신 임시 폴더를 돌려준다.
  await app.evaluate(({ dialog }, d) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [d] })) as never;
  }, dir);

  const win = await app.firstWindow();
  await win.evaluate(() => (location.hash = '#/screens'));
  await expect(win.getByRole('heading', { level: 1, name: '보관함' })).toBeVisible();
  const count = async () => {
    const t = await win
      .locator('.uma-page-header')
      .getByText(/^\d+장$/)
      .textContent({ timeout: 500 })
      .catch(() => '0장');
    return Number.parseInt(t ?? '0', 10);
  };
  const before = await count();

  await win.getByTestId('screens-folder-menu').click();
  await win.getByRole('button', { name: /폴더 지정|바꾸기/ }).click();
  await expect(win.getByRole('textbox', { name: '스크린샷 폴더' })).toHaveValue(dir);
  const sw = win.getByRole('switch', { name: '자동 가져오기' });
  if ((await sw.getAttribute('aria-checked')) !== 'true') await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');

  // 1×1 PNG
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  await writeFile(join(dir, 'shot-1.png'), png);
  await writeFile(join(dir, 'note.txt'), 'x');
  await expect.poll(count, { timeout: 15_000 }).toBe(before + 1);
});
