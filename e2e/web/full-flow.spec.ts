import { test, type Page } from '@playwright/test';
import { backupRoundTrip, runFullFlow, type FlowEnv } from '../flow.ts';

const webEnv = (page: Page): FlowEnv => ({
  go: (route) => page.goto(`./#${route}`).then(() => undefined),
  chooseFile: async (open, file) => {
    const chooser = page.waitForEvent('filechooser');
    await open();
    await (await chooser).setFiles(file);
  },
  saveFile: async (save) => {
    const downloading = page.waitForEvent('download');
    await save();
    const chunks: Buffer[] = [];
    for await (const c of await (await downloading).createReadStream()) chunks.push(c as Buffer);
    return Buffer.concat(chunks);
  },
  reload: () => page.reload().then(() => undefined),
});

test.beforeEach(async ({ page }) => {
  // 파일 저장 창 대신 다운로드로 받게 한다(Playwright가 저장 창을 다룰 수 없음)
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined });
  });
});

test('전체 흐름: 보유 등록 → 목표 → 덱 → 가계도 → 평가 → 구입장, 그리고 ZIP 백업 왕복 @phone', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const env = webEnv(page);
  await runFullFlow(page, env);
  await backupRoundTrip(page, env);
});
