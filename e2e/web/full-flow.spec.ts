import { test, type Page } from '@playwright/test';
import { backupRoundTrip, runFullFlow, type FlowEnv } from '../flow.ts';
import { chooseFiles, disableSavePicker, downloadedBytes } from '../helpers.ts';

const webEnv = (page: Page): FlowEnv => ({
  go: (route) => page.goto(`./#${route}`).then(() => undefined),
  chooseFile: (open, file) => chooseFiles(page, open, file),
  saveFile: (save) => downloadedBytes(page, save),
  reload: () => page.reload().then(() => undefined),
});

test.beforeEach(({ page }) => disableSavePicker(page).then(() => undefined));

test('전체 흐름: 보유 등록 → 목표 → 덱 → 가계도 → 평가 → 구입장, 그리고 ZIP 백업 왕복 @phone', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const env = webEnv(page);
  await runFullFlow(page, env);
  await backupRoundTrip(page, env);
});
