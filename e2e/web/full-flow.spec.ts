import { test } from '@playwright/test';
import { runFullFlow } from '../flow.ts';

test('전체 흐름: 보유 등록 → 목표 → 덱 → 가계도 → 평가 → 구입장', async ({ page }) => {
  test.setTimeout(120_000);
  await runFullFlow(page, {
    go: (route) => page.goto(`./#${route}`).then(() => undefined),
    chooseFile: async (open, file) => {
      const chooser = page.waitForEvent('filechooser');
      await open();
      await (await chooser).setFiles(file);
    },
  });
});
