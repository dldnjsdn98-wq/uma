import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { launchApp } from './app.ts';

/**
 * AI에게 물어보기의 화면(TRN-17, T23): 육성 화면을 읽어 추천 카드에서 묻고 답을 받는다.
 * 인터넷에는 보내지 않는다: main의 fetch를 가짜로 바꾼다. UMA_SHOTS를 주면 그 폴더에 캡처를 남긴다
 */
const KEY = 'sk-test-0123456789';
const fixture = (name: string) =>
  fileURLToPath(new URL(`../../fixtures/capture/${name}`, import.meta.url));
const SCREEN = readFileSync(fixture('tablet/tablet_hud_left09.jpg')).toString('base64');

let app: ElectronApplication;
test.beforeAll(async () => {
  app = await launchApp();
});
test.afterAll(async () => {
  await app?.close();
});

const shot = async (page: Page, name: string) => {
  const dir = process.env.UMA_SHOTS;
  if (dir) await page.screenshot({ path: `${dir}/${name}.png` });
};
const sent = () => app.evaluate(() => (globalThis as unknown as { __sent: string[] }).__sent);

test('키를 넣기 전에는 나가지 않고, 누르면 앱과 오버레이가 같은 답 하나를 보인다', async () => {
  test.setTimeout(180_000);
  const win = await app.firstWindow();
  // 영상의 장면마다 같은 육성 화면 한 장을 보인다. 한 턴에 머무는 동안 천천히 넘어간다
  await win.addInitScript((jpeg) => {
    const make = window.createImageBitmap.bind(window);
    const bytes = Uint8Array.from(atob(jpeg), (c) => c.charCodeAt(0));
    window.createImageBitmap = (async (src: ImageBitmapSource, ...rest: []) => {
      if (!(src instanceof HTMLVideoElement)) return make(src, ...rest);
      await new Promise((r) => setTimeout(r, 400));
      return make(new Blob([bytes], { type: 'image/jpeg' }));
    }) as typeof window.createImageBitmap;
  }, SCREEN);
  await win.reload();
  await expect(win.getByRole('heading', { level: 1 })).toBeVisible();
  await win.waitForFunction(() => location.hash.length > 2);

  await app.evaluate(({ dialog, safeStorage }, video) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [video] })) as never;
    // 가상 화면에는 열쇠고리가 없다. 있는 것으로 하고 나머지는 실제로 돌린다.
    safeStorage.getSelectedStorageBackend = () => 'gnome_libsecret';
    safeStorage.isEncryptionAvailable = () => true;
    const g = globalThis as unknown as { fetch: typeof fetch; __sent: string[] };
    g.__sent = [];
    g.fetch = async (url, init) => {
      const { pathname } = new URL(String(url));
      g.__sent.push(pathname);
      const json = (x: unknown) =>
        new Response(JSON.stringify(x), { headers: { 'content-type': 'application/json' } });
      if (pathname === '/v1/models')
        return json({
          data: [
            {
              type: 'model',
              id: 'claude-x',
              display_name: '시험 모델',
              capabilities: {
                structured_outputs: { supported: true },
                effort: { low: { supported: true } },
              },
            },
          ],
          has_more: false,
        });
      const { messages } = JSON.parse(String(init!.body)) as { messages: { content: string }[] };
      const text = messages[0]!.content;
      // 앱의 추천이 있으면 그것을, 없으면 첫 행동을 고른다
      const told = /^추천: (.+?)(?: 또는 .+)?\. /m.exec(text)?.[1];
      const numbers = [...text.matchAll(/^(\d+)\. (.+)$/gm)];
      const pick = Number(numbers.find((x) => x[2] === told)?.[1] ?? 1);
      await new Promise((r) => setTimeout(r, 1500));
      return json({
        type: 'message',
        role: 'assistant',
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              pick,
              alt: pick === 1 ? 2 : 1,
              reason: '지금 체력에 알맞은 행동이에요',
            }),
          },
        ],
        stop_reason: 'end_turn',
        usage: { input_tokens: 1200, output_tokens: 40 },
      });
    };
  }, fixture('synthetic-training.webm'));

  await win.evaluate(() => (location.hash = '#/training'));
  await win.getByRole('button', { name: '녹화 영상' }).click();
  await expect(win.getByText('인식 중', { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(win.locator('.training-head').first()).toContainText(
    /(주니어|클래식|시니어) \d+월/,
    { timeout: 60_000 },
  );
  const askButton = win.getByRole('button', { name: 'AI에게 물어보기' });
  await expect(askButton).toHaveCount(0);

  // 설정: 동의 → 키 → 모델
  await win.getByRole('button', { name: '보일 추천 고르기' }).click();
  await win.getByRole('button', { name: 'AI 설정' }).click();
  const dialog = win.getByRole('dialog', { name: 'AI에게 물어보기' });
  await expect(dialog.getByLabel('API 키')).toHaveCount(0);
  await shot(win, 'consent');
  await dialog.getByRole('checkbox').click();
  await dialog.getByLabel('API 키', { exact: true }).fill(KEY);
  expect(await sent()).toEqual([]);
  await dialog.getByRole('button', { name: '저장' }).click();
  await dialog.getByLabel('모델').selectOption({ label: '시험 모델' });
  expect(await sent()).toEqual(['/v1/models']);
  await shot(win, 'settings');
  await dialog.getByRole('button', { name: '닫기' }).click();

  // 오버레이에서 눌러도 앱 창이 한 번만 보낸다
  await expect(askButton).toBeVisible();
  await shot(win, 'card');
  const [overlay] = await Promise.all([
    app.waitForEvent('window'),
    win.getByRole('button', { name: '오버레이 열기' }).click(),
  ]);
  await overlay.getByRole('button', { name: 'AI에게 물어보기' }).click();
  await expect(win.getByText('AI의 답을 기다리는 중')).toBeVisible();
  await shot(overlay, 'overlay-waiting');
  for (const page of [win, overlay])
    await expect(page.locator('.training-ask__answer')).toContainText(
      '지금 체력에 알맞은 행동이에요',
    );
  await shot(win, 'answer');
  await shot(overlay, 'overlay-answer');
  expect(await sent()).toEqual(['/v1/models', '/v1/messages']);

  // 화면 저장소 어디에도 키가 없다
  const stored = await win.evaluate(async () => {
    const out: unknown[] = [{ ...localStorage }];
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((done, fail) => {
        const r = indexedDB.open(name!);
        r.onsuccess = () => done(r.result);
        r.onerror = () => fail(r.error);
      });
      for (const s of db.objectStoreNames)
        out.push(
          await new Promise((done) => {
            const r = db.transaction(s).objectStore(s).getAll();
            r.onsuccess = () => done(r.result);
          }),
        );
      db.close();
    }
    return JSON.stringify(out);
  });
  expect(stored).toContain('claude-x');
  expect(stored).not.toContain(KEY);
});
