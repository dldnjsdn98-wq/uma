import { _electron as electron, expect, test } from '@playwright/test';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 단일 인스턴스와 데이터 폴더 이동(T17 리뷰 I4).
 * 앱이 켜진 채 데이터 폴더 이동을 예약하고 앱을 한 번 더 실행하면, 두 번째 실행은 이동하지 않고 꺼져야 한다.
 * 이동은 첫 앱을 끄고 다시 켤 때 일어난다.
 */
const appDir = fileURLToPath(new URL('../../apps/desktop/', import.meta.url));
const electronPath = createRequire(appDir)('electron') as unknown as string;
const args = [appDir, ...(process.env.CI ? ['--no-sandbox'] : [])];
// electron.launch는 root일 때 --no-sandbox를 알아서 붙이지만 직접 spawn할 때는 붙여야 한다(컨테이너).
const spawnArgs =
  process.getuid?.() === 0 && !args.includes('--no-sandbox') ? [...args, '--no-sandbox'] : args;

test('앱이 켜져 있으면 두 번째 실행은 데이터 폴더를 옮기지 않고 끝난다', async () => {
  const base = mkdtempSync(join(tmpdir(), 'uma-e2e-single-'));
  const target = join(mkdtempSync(join(tmpdir(), 'uma-e2e-target-')), 'data');
  const env = { ...process.env, ELECTRON_RENDERER_URL: '', UMA_DEV_BASE_DIR: base };
  const configFile = join(base, 'desktop-config.json');

  const first = await electron.launch({ executablePath: electronPath, args, env });
  await (await first.firstWindow()).waitForLoadState('domcontentloaded');
  await first.evaluate(({ app }) => {
    const g = globalThis as { secondInstance?: number };
    g.secondInstance = 0;
    app.on('second-instance', () => (g.secondInstance = (g.secondInstance ?? 0) + 1));
  });

  // 실행 중에 이동을 예약해 둔다(설정 > 데스크톱에서 "나중에"를 고른 상태)
  writeFileSync(configFile, JSON.stringify({ updateChannel: 'stable', pendingDataDir: target }));

  const code = await new Promise<number | null>((resolve, reject) => {
    const p = spawn(electronPath, spawnArgs, { env, stdio: 'ignore' });
    const t = setTimeout(() => {
      p.kill();
      reject(new Error('두 번째 실행이 끝나지 않음'));
    }, 30_000);
    p.on('exit', (c) => {
      clearTimeout(t);
      resolve(c);
    });
  });
  expect(code).toBe(0);
  // 첫 앱이 두 번째 실행을 알아챘다(잠금이 같은 기본 폴더에 있다)
  await expect
    .poll(() => first.evaluate(() => (globalThis as { secondInstance?: number }).secondInstance))
    .toBe(1);
  // 두 번째 실행은 아무것도 옮기거나 바꾸지 않았다
  expect(existsSync(target)).toBe(false);
  expect(JSON.parse(readFileSync(configFile, 'utf8'))).toEqual({
    updateChannel: 'stable',
    pendingDataDir: target,
  });
  await first.close();

  // 첫 앱을 끄고 다시 켜면 그때 옮긴다
  const again = await electron.launch({ executablePath: electronPath, args, env });
  await (await again.firstWindow()).waitForLoadState('domcontentloaded');
  expect(existsSync(join(target, '.uma-gongbang-data'))).toBe(true);
  expect(JSON.parse(readFileSync(configFile, 'utf8'))).toEqual({
    updateChannel: 'stable',
    dataDir: target,
  });
  expect(await again.evaluate(({ app }) => app.getPath('userData'))).toBe(target);
  await again.close();
});

test('메인 창을 닫으면 클릭 통과 오버레이도 닫히고 앱이 끝난다', async () => {
  const base = mkdtempSync(join(tmpdir(), 'uma-e2e-overlay-'));
  const env = { ...process.env, ELECTRON_RENDERER_URL: '', UMA_DEV_BASE_DIR: base };
  const app = await electron.launch({ executablePath: electronPath, args, env });
  const win = await app.firstWindow();
  await win.waitForLoadState('domcontentloaded');
  expect(await win.evaluate(() => window.umaDesktop!.overlay!.open('training', true))).toBe(true);
  await expect
    .poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length))
    .toBe(2);

  const exited = new Promise<void>((resolve) => app.process().once('exit', () => resolve()));
  await win.close();
  await exited; // 오버레이만 남아 앱이 살아 있으면 여기서 시간 초과
});
