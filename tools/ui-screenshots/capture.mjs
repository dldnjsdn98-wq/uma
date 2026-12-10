/**
 * packages/ui/README.md 스크린샷을 다시 찍는다.
 *   pnpm build:web && pnpm ui:screenshots
 * vite preview(4173)를 띄워 갤러리(gallery.html)와 셸 화면을 찍어 packages/ui/docs/에 저장한다.
 */
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';

const root = fileURLToPath(new URL('../../', import.meta.url));
const out = `${root}packages/ui/docs`;
const base = 'http://localhost:4173';

async function waitFor(url, ms = 30_000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* 아직 안 뜸 */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`서버가 뜨지 않았습니다: ${url}`);
}

const server = spawn('pnpm', ['--filter', '@uma/web', 'preview'], {
  cwd: root,
  stdio: 'ignore',
  detached: true,
});
try {
  await waitFor(`${base}/`);
  await mkdir(out, { recursive: true });
  const browser = await chromium.launch();

  for (const theme of ['light', 'dark']) {
    const page = await browser.newPage({
      viewport: { width: 1100, height: 900 },
      deviceScaleFactor: 2,
    });
    await page.goto(`${base}/gallery.html${theme === 'dark' ? '#dark' : ''}`);
    await page.waitForSelector('[data-shot="tokens"]');
    await page.addStyleTag({ content: '*{animation:none!important;transition:none!important}' });
    for (const id of ['tokens', 'icons', 'buttons', 'tabs', 'picker', 'feedback']) {
      await page.locator(`[data-shot="${id}"]`).screenshot({ path: `${out}/${id}-${theme}.png` });
    }
    if (theme === 'light') {
      await page.getByRole('button', { name: '토스트', exact: true }).click();
      await page.getByRole('button', { name: '성공' }).click();
      await page.getByRole('button', { name: '오류' }).click();
      await page.getByRole('button', { name: '대화상자', exact: true }).click();
      await page.waitForTimeout(150);
      await page.screenshot({ path: `${out}/dialog-toast-light.png` });
    }
    await page.close();
  }

  // 셸: 데스크톱 폭, 폰 세로
  const desk = await browser.newPage({
    viewport: { width: 1280, height: 760 },
    deviceScaleFactor: 2,
  });
  await desk.goto(`${base}/#/example/components`);
  await desk.getByRole('heading', { level: 1 }).waitFor();
  await desk.addStyleTag({ content: '*{animation:none!important;transition:none!important}' });
  await desk.screenshot({ path: `${out}/shell-desktop.png` });
  await desk.close();

  const phone = await browser.newPage({ ...devices['Pixel 7'] });
  await phone.goto(`${base}/#/example/components`);
  await phone.getByRole('heading', { level: 1 }).waitFor();
  await phone.addStyleTag({ content: '*{animation:none!important;transition:none!important}' });
  await phone.screenshot({ path: `${out}/shell-phone.png` });
  await phone.close();

  await browser.close();
  console.log(`저장: ${out}`);
} finally {
  process.kill(-server.pid);
}
