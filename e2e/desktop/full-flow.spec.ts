import { _electron as electron, test, type ElectronApplication } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runFullFlow } from '../flow.ts';

const appDir = fileURLToPath(new URL('../../apps/desktop/', import.meta.url));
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

test('전체 흐름(데스크톱): 보유 등록 → 목표 → 덱 → 가계도 → 평가 → 구입장', async () => {
  test.setTimeout(120_000);
  const win = await app.firstWindow();
  await win.waitForLoadState('domcontentloaded');
  // 셸이 '/'를 첫 화면으로 바꾼 뒤에 옮긴다(electron.spec과 같은 이유)
  await win.waitForFunction(() => location.hash.length > 2);
  await runFullFlow(win, {
    go: async (route) => {
      await win.evaluate((r) => (location.hash = `#${r}`), route);
    },
    chooseFile: async (open, file) => {
      // 네이티브 열기 대화상자 대신 임시 파일을 돌려준다
      const path = join(mkdtempSync(join(tmpdir(), 'uma-e2e-flow-')), file.name);
      writeFileSync(path, file.buffer);
      await app.evaluate(({ dialog }, p) => {
        dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [p] })) as never;
      }, path);
      await open();
    },
  });
});
