import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 녹화 영상(CAP-06, T17 D2): 육성 도우미와 가져오기가 고른 영상을 blob: 주소의 <video>로 읽는다.
 * 데스크톱 화면에는 CSP가 있어 웹판 테스트로는 막히는 것을 볼 수 없다.
 */
const appDir = fileURLToPath(new URL('../../apps/desktop/', import.meta.url));
const electronPath = createRequire(appDir)('electron') as unknown as string;
const fixture = (name: string) =>
  fileURLToPath(new URL(`../../fixtures/capture/${name}`, import.meta.url));
/** 합성 영상에 맞춘 화면 프로필(앱 기본값은 실기기 보정값) */
const PROFILES = JSON.parse(readFileSync(fixture('synthetic-profiles.json'), 'utf8')) as unknown;

let app: ElectronApplication;

test.beforeAll(async () => {
  app = await electron.launch({
    executablePath: electronPath,
    args: [appDir, ...(process.env.CI ? ['--no-sandbox'] : [])],
    // 빈 임시 프로필(electron.spec.ts와 같은 이유)
    env: {
      ...process.env,
      ELECTRON_RENDERER_URL: '',
      UMA_DEV_BASE_DIR: mkdtempSync(join(tmpdir(), 'uma-e2e-profile-')),
    },
  });
  const win = await app.firstWindow();
  await win.addInitScript((p) => {
    (window as unknown as { __umaScreenProfiles: unknown }).__umaScreenProfiles = p;
  }, PROFILES);
  await win.reload();
  await expect(win.getByRole('heading', { level: 1 })).toBeVisible();
  // 첫 화면으로 옮기는 것이 끝난 뒤에 주소를 바꾼다
  await win.waitForFunction(() => location.hash.length > 2);
});

test.afterAll(async () => {
  await app?.close();
});

/** 파일 열기 대화상자 대신 이 영상을 고른 것으로 한다 */
const pickVideo = (path: string) =>
  app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [p] })) as never;
  }, path);

test('가져오기: 녹화 영상을 열어 화면을 인식한다', async () => {
  test.setTimeout(120_000);
  const win = await app.firstWindow();
  await pickVideo(fixture('synthetic-owned-cards.webm'));
  await win.evaluate(() => (location.hash = '#/import/live'));
  await expect(win.getByRole('heading', { name: '게임 화면에서 가져오기' })).toBeVisible();
  await win.getByRole('button', { name: '녹화 영상' }).click();
  await expect(win.getByText('보유 우마무스메 목록')).toBeVisible({ timeout: 60_000 });
});

test('육성 도우미: 녹화 영상을 열어 화면을 인식한다', async () => {
  test.setTimeout(120_000);
  const win = await app.firstWindow();
  await pickVideo(fixture('synthetic-training.webm'));
  await win.evaluate(() => (location.hash = '#/training'));
  await expect(win.getByRole('heading', { level: 1, name: '육성 도우미' })).toBeVisible();
  // 빈 화면에서 바로 연다. 육성은 영상을 열면 저절로 시작된다(B4).
  await win.getByRole('button', { name: '녹화 영상' }).click();
  // 첫 프레임을 다 읽을 때까지는 준비 중(OCR 불러오기 때문에 10초쯤 걸린다, D36)
  await expect(win.getByText('인식 준비 중')).toBeVisible();
  // 읽기 전에는 진행 탭이 비어 있고, 읽으면 머리에 지금 턴이 나온다
  await win.getByRole('tab', { name: '진행' }).click();
  const noHud = win.getByText('게임 화면을 아직 못 읽었어요');
  await expect(noHud).toBeVisible();
  await expect(win.getByText('인식 중')).toBeVisible({ timeout: 60_000 });
  await expect(win.locator('.training-head').first()).toContainText(
    /(주니어|클래식|시니어) \d+월/,
    { timeout: 60_000 },
  );
  await expect(noHud).toBeHidden();
  await expect(win.getByText('화면 공유가 끝났어요')).toHaveCount(0);

  // 끝낸 뒤 새 육성을 시작해도 새 기록이 닫히지 않고, 다시 열어도 두 기록이 모두 남는다(D99, 실제 IndexedDB)
  for (let runs = 2; runs <= 4; runs++) {
    await win.getByRole('button', { name: '육성 끝내기' }).click();
    await win.getByRole('button', { name: '새 육성 시작' }).click();
    await expect(win.getByRole('button', { name: '육성 끝내기' })).toBeVisible();
    await win.getByRole('tab', { name: '기록' }).click();
    await expect(win.getByRole('table').getByRole('row')).toHaveCount(runs + 1);
  }
  // 저장과 저장소 알림이 모두 지나간 뒤에도 그대로다
  await win.waitForTimeout(2000);
  await expect(win.getByText('진행 중인 육성이 없어요')).toHaveCount(0);
  await win.reload();
  await win.getByRole('tab', { name: '기록' }).click();
  await expect(win.getByRole('table').getByRole('row')).toHaveCount(5);
});
