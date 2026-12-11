import { _electron as electron, expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** T18 성능 측정(데스크톱): 실행 → 첫 창 → 첫 화면 제목. 기준은 넉넉한 회귀 경보선. */
const appDir = fileURLToPath(new URL('../../apps/desktop/', import.meta.url));
const electronPath = createRequire(appDir)('electron') as unknown as string;

test('시작 시간(데스크톱): 실행부터 첫 화면 제목까지', async () => {
  const t0 = Date.now();
  const app = await electron.launch({
    executablePath: electronPath,
    args: [appDir, ...(process.env.CI ? ['--no-sandbox'] : [])],
    // 개발자의 개발 프로필을 건드리지 않게 빈 임시 프로필로 돈다
    env: {
      ...process.env,
      ELECTRON_RENDERER_URL: '',
      UMA_DEV_BASE_DIR: mkdtempSync(join(tmpdir(), 'uma-e2e-profile-')),
    },
  });
  try {
    const win = await app.firstWindow();
    const windowMs = Date.now() - t0;
    await expect(win.getByRole('heading', { level: 1 })).toBeVisible();
    const ms = Date.now() - t0;
    for (const [name, v] of [
      ['첫 창', windowMs],
      ['첫 화면 제목', ms],
    ] as const) {
      test.info().annotations.push({ type: 'perf', description: `${name}: ${v}ms` });
    }
    expect(ms).toBeLessThan(10_000);
  } finally {
    await app.close();
  }
});
