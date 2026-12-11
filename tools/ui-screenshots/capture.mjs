/**
 * UI 갤러리(#/ui-gallery) 라이트·다크 캡처. packages/ui/docs/에 저장한다.
 *   pnpm build:web && pnpm ui:screenshots
 */
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';

const root = fileURLToPath(new URL('../../', import.meta.url));
const out = `${root}packages/ui/docs`;
const base = 'http://localhost:4173';
const STILL = '*{animation:none!important;transition:none!important}';
const SECTIONS = [
  'color',
  'type',
  'rail',
  'pedigree',
  'cards',
  'controls',
  'data',
  'picker',
  'feedback',
  'icons',
];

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

/** UI 갤러리는 preview 기능이라 '개발 중 기능'을 먼저 켠다(새 페이지는 저장소가 비어 있다). */
async function enablePreview(page) {
  await page.goto(`${base}/#/settings`);
  await page.getByRole('switch', { name: '개발 중 기능' }).click();
  await page.getByRole('switch', { name: '개발 중 기능', checked: true }).waitFor();
  // 저장(IndexedDB)이 끝난 뒤에 옮긴다
  await page.waitForFunction(
    () =>
      new Promise((done) => {
        const open = indexedDB.open('uma-gongbang');
        open.onsuccess = () => {
          const req = open.result
            .transaction('records')
            .objectStore('records')
            .get(['shell.settings', '']);
          req.onsuccess = () => done(req.result?.showPreview === true);
          req.onerror = () => done(false);
        };
        open.onerror = () => done(false);
      }),
  );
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
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
    });
    await enablePreview(page);
    await page.goto(`${base}/#/ui-gallery?theme=${theme}`);
    await page.locator('[data-shot="icons"]').waitFor();
    await page.addStyleTag({ content: STILL });
    await page.screenshot({ path: `${out}/gallery-${theme}.png` }); // 첫 화면(셸 포함)
    await page.screenshot({ path: `${out}/gallery-full-${theme}.png`, fullPage: true });
    for (const id of SECTIONS) {
      await page.locator(`[data-shot="${id}"]`).screenshot({ path: `${out}/${id}-${theme}.png` });
    }
    // 드로어 + 토스트
    await page.getByRole('row', { name: /직선 가속/ }).click();
    await page.getByRole('button', { name: '토스트' }).click();
    await page.waitForTimeout(100);
    await page.screenshot({ path: `${out}/drawer-${theme}.png` });
    await page.keyboard.press('Escape');
    // 명령 팔레트
    await page.keyboard.press('Control+K');
    await page.getByRole('dialog', { name: '명령 팔레트' }).waitFor();
    await page.keyboard.type('ㅅ');
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${out}/palette-${theme}.png` });
    await page.close();
  }

  const phone = await browser.newPage({ ...devices['Pixel 7'] });
  await enablePreview(phone);
  await phone.goto(`${base}/#/ui-gallery?theme=light`);
  await phone.locator('[data-shot="icons"]').waitFor();
  await phone.addStyleTag({ content: STILL });
  await phone.screenshot({ path: `${out}/phone-light.png` });
  await phone.goto(`${base}/#/ui-gallery?theme=dark`);
  await phone.locator('[data-shot="rail"]').scrollIntoViewIfNeeded();
  await phone.screenshot({ path: `${out}/phone-dark.png` });
  await phone.close();

  await browser.close();
  process.stdout.write(`저장: ${out}\n`);
} finally {
  process.kill(-server.pid);
}
