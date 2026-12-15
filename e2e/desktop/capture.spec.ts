import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 게임 창 캡처(T04): 창 목록 → 고른 창만 허락 → getDisplayMedia로 프레임을 받는다(읽기 전용) */
const appDir = fileURLToPath(new URL('../../apps/desktop/', import.meta.url));
const electronPath = createRequire(appDir)('electron') as unknown as string;

let app: ElectronApplication;

test.beforeAll(async () => {
  app = await electron.launch({
    executablePath: electronPath,
    args: [appDir, ...(process.env.CI ? ['--no-sandbox'] : [])],
    // 빈 임시 프로필: 공용 개발 프로필(~/.config/uma-gongbang-dev)에 다른 브랜치가 더 새 버전 store를 써 두면
    // 이 트리의 셸이 그 store를 열지 못해 시작에 실패한다(APK 108 검증 중 #107의 설정 v5 → #106 트리 v4)
    env: {
      ...process.env,
      ELECTRON_RENDERER_URL: '',
      UMA_DEV_BASE_DIR: mkdtempSync(join(tmpdir(), 'uma-e2e-profile-')),
    },
  });
});

test.afterAll(async () => {
  await app?.close();
});

test('창 목록을 받고, 고르지 않은 getDisplayMedia는 거부, 고른 창은 프레임이 온다', async () => {
  const win = await app.firstWindow();
  await win.waitForLoadState('domcontentloaded');
  await expect(win.getByRole('heading', { level: 1 })).toBeVisible();
  // 가상 화면(Xvfb)에서는 나열이 가끔 비고, 빈 나열 한 번에 약 3초 걸린다(앱이 3번까지 다시 묻는다).
  // 몇 번 다시 물어 환경에 화면이 정말 없을 때만 건너뛰고, 그만큼 시간 여유를 둔다(최악 약 30초 + 캡처).
  test.setTimeout(120_000);
  let sources: { id: string; kind: 'window' | 'screen' }[] = [];
  for (let i = 0; i < 3 && !sources.length; i++)
    sources = await win.evaluate(() => window.umaDesktop!.capture.listSources());
  test.skip(sources.length === 0, '이 환경은 캡처할 창·화면이 없다');
  // 고르지 않으면 main이 허락하지 않는다
  const denied = await win.evaluate(async () => {
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      s.getTracks().forEach((t) => t.stop());
      return 'granted';
    } catch (e) {
      return (e as DOMException).name;
    }
  });
  expect(denied).not.toBe('granted');
  expect(await win.evaluate(() => window.umaDesktop!.capture.select('window:nope'))).toBe(false);
  const target = sources.find((s) => s.kind === 'screen') ?? sources[0]!;
  const frame = await win.evaluate(async (id) => {
    if (!(await window.umaDesktop!.capture.select(id))) return null;
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    const video = document.createElement('video');
    video.muted = true;
    video.srcObject = stream;
    await video.play();
    await new Promise((r) => setTimeout(r, 500));
    const bmp = await createImageBitmap(video);
    const size = [bmp.width, bmp.height];
    bmp.close();
    stream.getTracks().forEach((t) => t.stop());
    return size;
  }, target.id);
  expect(frame).not.toBeNull();
  expect(frame![0]).toBeGreaterThan(0);
});
