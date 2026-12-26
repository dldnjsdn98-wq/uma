import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * AI에게 물어보기의 데스크톱 쪽(T23): 묶인 SDK와 실제 safeStorage로 main을 지나는 길을 본다.
 * 인터넷에는 보내지 않는다: main의 fetch를 가짜로 바꾼다.
 */
const appDir = fileURLToPath(new URL('../../apps/desktop/', import.meta.url));
const electronPath = createRequire(appDir)('electron') as unknown as string;
const KEY = 'sk-test-0123456789';

let app: ElectronApplication;
const base = mkdtempSync(join(tmpdir(), 'uma-e2e-profile-'));

test.beforeAll(async () => {
  app = await electron.launch({
    executablePath: electronPath,
    args: [appDir, ...(process.env.CI ? ['--no-sandbox'] : [])],
    env: { ...process.env, ELECTRON_RENDERER_URL: '', UMA_DEV_BASE_DIR: base },
  });
});
test.afterAll(async () => {
  await app?.close();
});

test('키를 저장하고 물으면 main이 정해진 주소로 보내고, 화면은 직접 보내지 못한다', async () => {
  const win = await app.firstWindow();
  await expect(win.getByRole('heading', { level: 1 })).toBeVisible();
  await app.evaluate(({ safeStorage }) => {
    const g = globalThis as unknown as { fetch: typeof fetch; __sent: string[] };
    g.__sent = [];
    g.fetch = async (url) => {
      g.__sent.push(String(url));
      return new Response(
        JSON.stringify({
          type: 'message',
          role: 'assistant',
          content: [{ type: 'text', text: '{"pick":2}' }],
          stop_reason: 'end_turn',
          usage: { input_tokens: 3, output_tokens: 1 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };
    // 가상 화면에는 열쇠고리가 없다. 있는 것으로 하고 나머지는 실제로 돌린다.
    safeStorage.getSelectedStorageBackend = () => 'gnome_libsecret';
    safeStorage.isEncryptionAvailable = () => true;
  });
  const sent = () => app.evaluate(() => (globalThis as unknown as { __sent: string[] }).__sent);
  const ask = () =>
    win.evaluate(() =>
      window.umaDesktop!.ai!.ask({
        provider: 'claude',
        model: 'claude-x',
        system: 's',
        input: 'i',
        schema: { type: 'object' },
      }),
    );

  expect(await ask()).toEqual({ ok: false, error: 'no-key' });
  expect(await sent()).toEqual([]);

  // 운영체제 암호화를 쓸 수 있는 동안 저장한다. 파일에 원문이 남지 않는다.
  expect(await win.evaluate((k) => window.umaDesktop!.ai!.setKey('claude', k), KEY)).toEqual({
    ok: true,
  });
  expect(readFileSync(join(base, 'ai-keys.json'), 'utf8')).not.toContain(KEY);
  expect(await ask()).toEqual({
    ok: true,
    json: { pick: 2 },
    usage: { input: 3, cached: 0, output: 1 },
  });
  expect(await sent()).toEqual(['https://api.anthropic.com/v1/messages']);

  // 화면의 CSP는 그대로다: 화면에서 직접 보내면 막힌다
  const blocked = await win.evaluate(async () => {
    const hit = new Promise<string>((done) =>
      document.addEventListener('securitypolicyviolation', (e) => done(e.effectiveDirective)),
    );
    await fetch('https://api.anthropic.com/v1/models').catch(() => undefined);
    return hit;
  });
  expect(blocked).toBe('connect-src');

  await win.evaluate(() => window.umaDesktop!.ai!.clearKey('claude'));
  expect(await ask()).toEqual({ ok: false, error: 'no-key' });
  expect(await sent()).toHaveLength(1);
});
