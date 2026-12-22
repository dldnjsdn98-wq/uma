import { expect, test, type ElectronApplication } from '@playwright/test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { backupRoundTrip, runFullFlow, type FlowEnv } from '../flow.ts';
import { launchApp, tempDir } from './app.ts';

let app: ElectronApplication;

test.beforeAll(async () => {
  app = await launchApp();
});

test.afterAll(async () => {
  await app?.close();
});

test('전체 흐름(데스크톱): 보유 등록 → 목표 → 덱 → 가계도 → 평가 → 구입장, 그리고 ZIP 백업 왕복', async () => {
  test.setTimeout(120_000);
  const win = await app.firstWindow();
  await win.waitForLoadState('domcontentloaded');
  // 셸이 '/'를 첫 화면으로 바꾼 뒤에 옮긴다(electron.spec과 같은 이유)
  await win.waitForFunction(() => location.hash.length > 2);
  const env: FlowEnv = {
    go: async (route) => {
      await win.evaluate((r) => (location.hash = `#${r}`), route);
    },
    chooseFile: async (open, file) => {
      // 네이티브 열기 대화상자 대신 임시 파일을 돌려준다
      const path = join(tempDir('uma-e2e-flow-'), file.name);
      writeFileSync(path, file.buffer);
      await app.evaluate(({ dialog }, p) => {
        dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [p] })) as never;
      }, path);
      await open();
    },
    saveFile: async (save) => {
      // 네이티브 저장 대화상자 대신 임시 경로를 돌려준다
      const path = join(tempDir('uma-e2e-flow-'), 'backup.zip');
      await app.evaluate(({ dialog }, p) => {
        dialog.showSaveDialog = (async () => ({ canceled: false, filePath: p })) as never;
      }, path);
      await save();
      await expect.poll(() => existsSync(path)).toBe(true);
      return readFileSync(path);
    },
    reload: () => win.reload().then(() => undefined),
  };
  await runFullFlow(win, env);
  await backupRoundTrip(win, env);
});
