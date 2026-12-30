import { _electron as electron, expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 켜고 아무것도 누르지 않으면 바깥으로 요청이 나가지 않는다(개인정보 안내의 약속).
 * Chromium이 스스로 보내는 요청(맞춤법 사전 등)도 잡으려고 모든 연결을 여기 둔 프록시로 보내 적는다.
 * main의 fetch(Node)는 프록시를 거치지 않으므로 따로 센다. 설치본의 업데이트 확인은 개발 실행에 없다.
 */
const appDir = fileURLToPath(new URL('../../apps/desktop/', import.meta.url));
const electronPath = createRequire(appDir)('electron') as unknown as string;
/** 맞춤법 사전은 켠 지 1초 안에 요청했다. 화면이 다 뜬 뒤로 이만큼 더 본다 */
const IDLE_MS = 8000;

test('켜고 가만히 두면 바깥 요청이 없다', async () => {
  const outside: string[] = [];
  const proxy = createServer((req, res) => {
    outside.push(`${req.method} ${req.url}`);
    res.writeHead(502).end();
  });
  proxy.on('connect', (req, socket) => {
    outside.push(`CONNECT ${req.url}`);
    socket.end('HTTP/1.1 502 Blocked\r\n\r\n');
  });
  await new Promise<void>((r) => proxy.listen(0, '127.0.0.1', r));
  const { port } = proxy.address() as AddressInfo;

  const app = await electron.launch({
    executablePath: electronPath,
    args: [
      `--proxy-server=http://127.0.0.1:${port}`,
      // 이 컴퓨터 안으로 가는 것도 빠짐없이 적는다
      '--proxy-bypass-list=<-loopback>',
      appDir,
      ...(process.env.CI ? ['--no-sandbox'] : []),
    ],
    env: {
      ...process.env,
      ELECTRON_RENDERER_URL: '',
      UMA_DEV_BASE_DIR: mkdtempSync(join(tmpdir(), 'uma-e2e-profile-')),
    },
  });
  try {
    await app.evaluate(() => {
      const g = globalThis as unknown as { fetch: typeof fetch; __sent: string[] };
      g.__sent = [];
      g.fetch = async (url) => {
        g.__sent.push(String(url));
        throw new Error('blocked');
      };
    });
    const win = await app.firstWindow();
    await expect(win.getByRole('heading', { level: 1 })).toBeVisible();
    await win.waitForTimeout(IDLE_MS);
    expect(outside).toEqual([]);
    expect(
      await app.evaluate(() => (globalThis as unknown as { __sent: string[] }).__sent),
    ).toEqual([]);

    // 이 시험이 정말 잡는지: 앱에서 바깥 주소를 부르면 프록시에 적힌다
    await app.evaluate(({ net }) => net.fetch('http://uma-e2e.invalid/').catch(() => undefined));
    expect(outside).toEqual(['GET http://uma-e2e.invalid/']);
  } finally {
    await app.close();
    proxy.close();
  }
});
