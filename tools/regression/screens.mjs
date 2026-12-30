/**
 * 모든 화면과 탭을 열어 캡처(.png), 접근성 트리(.txt), 콘솔 오류(console.log)를 남긴다. 먼저 `pnpm build`가 필요하다.
 *   node tools/regression/screens.mjs <작업 폴더> <결과 폴더> web|desktop
 *
 * 빈 상태로 한 번, 공개 데이터의 예시 보유와 목표를 넣고 한 번 돈다(개인정보 없음). 새 화면은 ROUTES에 더한다.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const [treeArg, out, kind] = process.argv.slice(2);
const tree = path.resolve(treeArg);
const { chromium, _electron } = createRequire(path.join(tree, 'package.json'))('@playwright/test');
const tempDir = (prefix) => fs.mkdtempSync(path.join(os.tmpdir(), prefix));
fs.mkdirSync(out, { recursive: true });

const ROUTES = [
  'home',
  'goal',
  'collection/cards',
  'collection/supports',
  'import',
  'import/photo',
  'import/json',
  'import/live',
  'deck',
  'skills',
  'skills/factors',
  'planner',
  'factors',
  'skill-budget',
  'stamina',
  'future',
  'screens',
  'receipts',
  'guides',
  'guides/scenario',
  'training', // 데스크톱·안드로이드 전용(웹에서는 없는 화면)
  'settings',
  'ui-gallery', // 설정 '인식 진단'을 켜야 열린다
];
/** 날짜가 바뀌어도 같은 화면이 나오게 고정한다 */
const NOW = new Date('2026-12-22T03:00:00Z');
const OWNED = {
  kind: 'owned-from-screenshots',
  cards: ['100101', '100201', '100301', '100501', '101301', '100601', '100701', '100801'],
  supports: ['30001', '30002', '30003', '30004', '30005', '30006', '30007', '30008', '30009'],
};
const ownedFile = path.join(tempDir('uma-regression-'), 'owned.json');
fs.writeFileSync(ownedFile, JSON.stringify(OWNED));

const log = [];
let where = '';
const note = (text) => log.push(`${where} | ${text}`);
function watch(page) {
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type()))
      note(`${m.type()} | ${m.text().split('\n')[0].slice(0, 200)}`);
  });
  page.on('pageerror', (e) => note(`pageerror | ${e.message.slice(0, 200)}`));
  page.on('requestfailed', (r) =>
    note(`requestfailed | ${r.url().replace(/-[\w-]{8}\./, '-HASH.')}`),
  );
}

async function settle(page) {
  await page
    .waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 15_000 })
    .catch(() => note('불러오는 중 표시가 끝나지 않음'));
  await page.waitForTimeout(500);
}
async function shot(page, name) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: path.join(out, `${name}.png`),
    animations: 'disabled',
    caret: 'hide',
  });
  fs.writeFileSync(path.join(out, `${name}.txt`), await page.locator('body').ariaSnapshot());
}
async function go(page, route) {
  await page.evaluate((r) => (location.hash = `#/${r}`), route);
  await page.reload();
  await page
    .getByRole('heading', { level: 1 })
    .first()
    .waitFor({ timeout: 15_000 })
    .catch(() => note('제목 없음'));
  await settle(page);
}
async function clickAndShoot(page, target, name) {
  where = name;
  if (!(await target.count()) || !(await target.isVisible()) || !(await target.isEnabled())) return;
  await target.click({ timeout: 4_000 }).catch(() => note('누르지 못함'));
  await settle(page);
  await shot(page, name);
}
/** 화면마다 한 장. deep이면 탭, 보기 전환(라디오), 표의 첫 줄까지 연다 */
async function sweep(page, tag, deep) {
  for (const route of ROUTES) {
    const name = `${tag}__${route.replace('/', '-')}`;
    where = name;
    await go(page, route);
    await shot(page, name);
    if (!deep) continue;
    const tabs = page.locator('#main [role=tab]');
    for (let i = 1, n = await tabs.count(); i < n; i++)
      await clickAndShoot(page, tabs.nth(i), `${name}__tab${i}`);
    if (route !== 'settings' && route !== 'goal') {
      await go(page, route);
      const radios = page.locator('#main [role=radio]');
      for (let i = 0, n = Math.min(await radios.count(), 14); i < n; i++) {
        if ((await radios.nth(i).count()) === 0) continue;
        if ((await radios.nth(i).getAttribute('aria-checked')) === 'true') continue;
        await clickAndShoot(page, radios.nth(i), `${name}__radio${i}`);
      }
    }
    await go(page, route);
    const row = page.locator('#main tbody tr[data-row], #main tbody tr[tabindex]').first();
    await clickAndShoot(page, row, `${name}__row`);
  }
}
/** 예시 보유와 목표를 넣고 UI 갤러리를 연다 */
async function seed(page, chooseFile) {
  where = 'seed';
  await go(page, 'import/json');
  await chooseFile(() => page.getByRole('button', { name: 'JSON 가져오기' }).click());
  await page.getByRole('button', { name: '반영', exact: true }).click();
  await page.getByText(/\d+종(을 반영했어요| 반영됨)/).waitFor();
  await go(page, 'goal');
  await page.getByRole('button', { name: '새 목표' }).first().click();
  const dialog = page.getByRole('dialog', { name: '새 목표' });
  await dialog.getByLabel('대회').selectOption('cm39');
  await dialog.getByLabel('이름').fill('한신');
  await dialog.getByRole('button', { name: '저장' }).click();
  await page.getByTestId('goal-chip').filter({ hasText: '한신' }).waitFor();
  await page.waitForTimeout(600); // 저장이 끝난 뒤 옮긴다
  await go(page, 'settings');
  // 기준 커밋 945aeab2에서는 이름이 '개발 중 기능'이다
  await page.getByRole('switch', { name: /^(인식 진단|개발 중 기능)$/ }).click();
  await page.waitForTimeout(600);
}

/** vite preview를 직접 띄운다(npx·pnpm을 거치면 끌 때 자식이 남아 다음 e2e 서버를 막는다) */
async function startPreview() {
  const vite = path.join(tree, 'node_modules/vite/bin/vite.js');
  const port = 4191;
  const server = spawn(process.execPath, [vite, 'preview', '--port', `${port}`, '--strictPort'], {
    cwd: path.join(tree, 'apps/web'),
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => String(d).includes(`${port}`) && resolve());
    server.on('exit', (code) => reject(new Error(`미리보기 서버가 꺼짐(${code})`)));
  });
  return { url: `http://localhost:${port}/`, stop: () => server.kill() };
}

async function web() {
  const server = await startPreview();
  const browser = await chromium.launch();
  try {
    const open = async (options) => {
      const context = await browser.newContext({
        baseURL: server.url,
        locale: 'ko-KR',
        timezoneId: 'Asia/Seoul',
        reducedMotion: 'reduce',
        ...options,
      });
      const page = await context.newPage();
      await page.clock.setFixedTime(NOW);
      watch(page);
      await page.goto('./');
      return page;
    };
    const choose = (page) => async (press) => {
      const chooser = page.waitForEvent('filechooser');
      await press();
      await (await chooser).setFiles(ownedFile);
    };
    const page = await open({ viewport: { width: 1280, height: 1400 } });
    await sweep(page, 'empty', false);
    await seed(page, choose(page));
    await sweep(page, 'full', true);
    await page.emulateMedia({ colorScheme: 'dark' });
    await sweep(page, 'dark', false);
    const phone = await open({
      viewport: { width: 412, height: 1400 },
      isMobile: true,
      hasTouch: true,
    });
    await seed(phone, choose(phone));
    await sweep(phone, 'phone', true);
  } finally {
    await browser.close();
    server.stop();
  }
}

async function desktop() {
  const appDir = path.join(tree, 'apps/desktop');
  const app = await _electron.launch({
    executablePath: createRequire(path.join(appDir, 'package.json'))('electron'),
    args: [appDir, '--no-sandbox'],
    env: {
      ...process.env,
      TZ: 'Asia/Seoul',
      ELECTRON_RENDERER_URL: '',
      UMA_DEV_BASE_DIR: tempDir('uma-regression-profile-'),
    },
  });
  try {
    const page = await app.firstWindow();
    watch(page);
    await page.waitForFunction(() => location.hash.length > 2);
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setContentSize(1280, 1000),
    );
    await page.clock.setFixedTime(NOW); // sweep이 화면마다 새로고침하므로 첫 화면부터 적용된다
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await sweep(page, 'empty', false);
    await seed(page, async (press) => {
      await app.evaluate(({ dialog }, file) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      }, ownedFile);
      await press();
    });
    await sweep(page, 'full', true);
  } finally {
    await app.close();
  }
}

try {
  await (kind === 'desktop' ? desktop() : web());
} catch (e) {
  note(`중단 | ${e.message}`);
  process.exitCode = 1;
} finally {
  fs.writeFileSync(path.join(out, 'console.log'), log.map((l) => `${l}\n`).join(''));
}
const shots = fs.readdirSync(out).filter((f) => f.endsWith('.png')).length;
process.stdout.write(`${kind}: 캡처 ${shots}장, 기록 ${log.length}줄\n`);
