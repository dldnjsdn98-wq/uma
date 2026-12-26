import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launchApp, tempDir } from './app.ts';

/**
 * AI에게 물어보기의 화면(TRN-17): 동의 → 키 → 모델 → 오버레이에서 묻기 → 답. 화면 인식부터 main의 SDK까지 실제로 돌리고,
 * 인터넷에는 보내지 않는다(main의 fetch를 가짜로 바꾼다)
 */
const fixture = (name: string) =>
  fileURLToPath(new URL(`../../fixtures/capture/${name}`, import.meta.url));
/** 한 턴에 머문 육성 화면(실기기 HUD). 체력이 낮아 앱은 휴식을 권한다 */
const HUD = readFileSync(fixture('tablet/tablet_hud_left05.jpg')).toString('base64');
const KEY = 'sk-test-0123456789';

let app: ElectronApplication;
let win: Page;

test.beforeAll(async () => {
  app = await launchApp(tempDir('uma-e2e-ask-'));
  win = await app.firstWindow();
  // 영상 대신 이 화면이 계속 보이게 한다. 합성 영상은 앱의 화면 프로필과 맞지 않는다(T15 결정 기록 D6)
  await win.addInitScript((hud) => {
    const still = new Blob([Uint8Array.from(atob(hud), (c) => c.charCodeAt(0))]);
    const make = window.createImageBitmap.bind(window) as (x: ImageBitmapSource) => unknown;
    window.createImageBitmap = ((x: ImageBitmapSource) =>
      make(x instanceof HTMLVideoElement ? still : x)) as never;
    const media = HTMLMediaElement.prototype;
    const at = Object.getOwnPropertyDescriptor(media, 'currentTime')!;
    Object.defineProperty(media, 'currentTime', {
      ...at,
      set(v: number) {
        at.set!.call(this, v % 5);
      },
    });
    Object.defineProperty(media, 'duration', { configurable: true, get: () => 3600 });
  }, HUD);
  await win.reload();
  await expect(win.getByRole('heading', { level: 1 })).toBeVisible();
  await win.waitForFunction(() => location.hash.length > 2);
});
test.afterAll(async () => {
  await app?.close();
});

test('동의하고 키를 넣어 모델을 고른 뒤, 누를 때만 한 번 묻고 답은 앱과 오버레이에 함께 보인다', async () => {
  test.setTimeout(180_000);
  await app.evaluate(({ safeStorage, dialog }, video) => {
    const g = globalThis as unknown as { fetch: typeof fetch; __sent: string[] };
    g.__sent = [];
    g.fetch = async (url) => {
      const { pathname } = new URL(String(url));
      g.__sent.push(pathname);
      const can = { supported: true };
      const body = pathname.endsWith('/models')
        ? {
            data: [
              {
                type: 'model',
                id: 'claude-x',
                display_name: 'Claude X',
                capabilities: { structured_outputs: can, effort: { low: can } },
              },
            ],
            has_more: false,
          }
        : {
            type: 'message',
            role: 'assistant',
            content: [
              { type: 'text', text: '{"pick":6,"alt":5,"reason":"체력이 낮아 쉬는 편이 좋아요"}' },
            ],
            stop_reason: 'end_turn',
            usage: { input_tokens: 321, output_tokens: 12 },
          };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    // 가상 화면에는 열쇠고리가 없다(ai.spec.ts와 같음)
    safeStorage.getSelectedStorageBackend = () => 'gnome_libsecret';
    safeStorage.isEncryptionAvailable = () => true;
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [video] })) as never;
  }, fixture('synthetic-training.webm'));
  const sent = () => app.evaluate(() => (globalThis as unknown as { __sent: string[] }).__sent);

  await win.evaluate(() => (location.hash = '#/training'));
  await win.getByRole('button', { name: 'AI 설정' }).click();
  await win.getByLabel('제공자').selectOption('claude');
  await expect(win.getByLabel('API 키', { exact: true })).toBeDisabled();
  await expect(win.getByText('요금은 내 계정으로 나가요')).toBeVisible();
  expect(await sent()).toEqual([]);
  await win.getByLabel('이 내용에 동의해요').check();
  await win.getByLabel('API 키', { exact: true }).fill(KEY);
  await win.getByRole('button', { name: '키 저장' }).click();
  await expect(win.getByText('키 저장됨')).toBeVisible();
  await win.getByLabel('모델', { exact: true }).selectOption('claude-x');
  await win.keyboard.press('Escape');

  await win.getByRole('button', { name: '녹화 영상' }).click();
  await win.getByRole('button', { name: '오버레이 열기' }).click();
  await expect.poll(() => app.windows().length).toBe(2);
  const overlay = app.windows().find((w) => w !== win)!;
  const ask = overlay.getByRole('button', { name: 'AI에게 물어보기' });
  await expect(ask).toBeVisible({ timeout: 60_000 });
  await expect(win.getByRole('button', { name: 'AI에게 물어보기' })).toBeVisible();
  // 여기까지는 설정에서 모델 목록만 받았다
  expect(await sent()).toEqual(['/v1/models']);

  await ask.click();
  await expect(overlay.getByText('같은 추천')).toBeVisible();
  await expect(win.getByText('체력이 낮아 쉬는 편이 좋아요')).toBeVisible();
  expect(await sent()).toEqual(['/v1/models', '/v1/messages']);

  await win.getByRole('button', { name: 'AI 설정' }).click();
  await expect(win.getByRole('region', { name: '이번 육성에서' })).toContainText('321');
  // 화면 어디에도 키가 없다
  for (const w of [win, overlay]) expect(await w.content()).not.toContain(KEY);
  await win.getByRole('button', { name: '키 지우기' }).click();
  await expect(win.getByLabel('이 내용에 동의해요')).not.toBeChecked();
});
