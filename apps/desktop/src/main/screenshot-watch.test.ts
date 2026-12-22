import { appendFile, mkdir, mkdtemp, symlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { IPC, type BridgeWatchedFile } from '@uma/platform/bridge';
import {
  createScreenshotWatcher,
  MAX_SCREENSHOT_BYTES,
  registerScreenshotWatchIpc,
  screenshotType,
  type WatchSender,
} from './screenshot-watch.ts';

const T0 = Date.UTC(2026, 11, 10, 3, 0, 0);

async function tempDir() {
  return mkdtemp(join(tmpdir(), 'uma-shots-'));
}

/** mtime을 지정해 파일을 쓴다 */
async function put(dir: string, name: string, data: string | Buffer, mtime: number) {
  const p = join(dir, name);
  await writeFile(p, data);
  await utimes(p, mtime / 1000, mtime / 1000);
  return p;
}

function setup(dir: string, since = T0) {
  let clock = T0 + 10_000;
  const got: BridgeWatchedFile[] = [];
  const onSince = vi.fn();
  const w = createScreenshotWatcher({
    dir,
    since,
    pollMs: 0,
    stableMs: 500,
    now: () => clock,
    onFiles: (f) => got.push(...f),
    onSince,
  });
  /** 두 번 살핀다(크기 안정 확인) */
  const settle = async () => {
    await w.scan();
    clock += 1000;
    await w.scan();
  };
  return { w, got, onSince, settle, tick: (ms: number) => (clock += ms) };
}

describe('스크린샷 이름 검사', () => {
  it('png·jpg·jpeg·webp만(대소문자 무관)', () => {
    expect(screenshotType('a.png')).toBe('image/png');
    expect(screenshotType('B.JPG')).toBe('image/jpeg');
    expect(screenshotType('c.jpeg')).toBe('image/jpeg');
    expect(screenshotType('d.webp')).toBe('image/webp');
    for (const bad of ['a.gif', 'a.bmp', 'a.txt', 'png', '.hidden.png', 'a/b.png', 'a\\b.png', ''])
      expect(screenshotType(bad)).toBeNull();
  });
});

describe('스크린샷 폴더 감시', () => {
  it('확장자: 이미지 네 종류만 알리고 형식을 붙인다', async () => {
    const dir = await tempDir();
    const t = T0 + 1000;
    await put(dir, 'a.png', 'p', t);
    await put(dir, 'b.JPEG', 'j', t);
    await put(dir, 'c.webp', 'w', t);
    await put(dir, 'd.gif', 'g', t);
    await put(dir, 'e.txt', 't', t);
    const { got, settle } = setup(dir);
    await settle();
    expect(got.map((f) => [f.name, f.type]).sort()).toEqual([
      ['a.png', 'image/png'],
      ['b.JPEG', 'image/jpeg'],
      ['c.webp', 'image/webp'],
    ]);
    expect(Buffer.from(got.find((f) => f.name === 'a.png')!.data).toString()).toBe('p');
    expect(got[0]!.lastModified).toBe(t);
    // 경로는 넘기지 않는다
    expect(Object.keys(got[0]!).sort()).toEqual(['data', 'lastModified', 'name', 'type']);
  });

  it('크기: 30MB를 넘는 파일은 읽지 않는다', async () => {
    const dir = await tempDir();
    await put(dir, 'big.png', Buffer.alloc(MAX_SCREENSHOT_BYTES + 1), T0 + 1000);
    await put(dir, 'ok.png', Buffer.alloc(10), T0 + 1000);
    const { got, settle } = setup(dir);
    await settle();
    expect(got.map((f) => f.name)).toEqual(['ok.png']);
  });

  it('하위 폴더와 심볼릭 링크는 보지 않는다', async () => {
    const dir = await tempDir();
    const outside = await tempDir();
    await mkdir(join(dir, 'sub'));
    await mkdir(join(dir, 'folder.png'));
    await put(dir, 'sub/inner.png', 'x', T0 + 1000);
    const secret = await put(outside, 'secret.png', 'secret', T0 + 1000);
    await symlink(secret, join(dir, 'link.png'));
    await put(dir, 'top.png', 'x', T0 + 1000);
    const { got, settle } = setup(dir);
    await settle();
    expect(got.map((f) => f.name)).toEqual(['top.png']);
  });

  it('쓰기 중인 파일은 크기가 멈출 때까지 기다린다', async () => {
    const dir = await tempDir();
    const p = await put(dir, 'shot.png', 'part1', T0 + 1000);
    const { got, w, tick } = setup(dir);
    await w.scan(); // 처음 봄
    expect(got).toEqual([]);
    tick(100);
    await w.scan(); // 크기는 같지만 아직 짧다
    expect(got).toEqual([]);
    await appendFile(p, '-part2');
    await utimes(p, (T0 + 2000) / 1000, (T0 + 2000) / 1000);
    tick(1000);
    await w.scan(); // 크기가 바뀜 → 다시 기다림
    expect(got).toEqual([]);
    tick(1000);
    await w.scan();
    expect(got.map((f) => Buffer.from(f.data).toString())).toEqual(['part1-part2']);
  });

  it('빈 파일(막 만들어진 파일)은 알리지 않는다', async () => {
    const dir = await tempDir();
    await put(dir, 'empty.png', '', T0 + 1000);
    const { got, settle } = setup(dir);
    await settle();
    await settle();
    expect(got).toEqual([]);
  });

  it('기준 시각(앱 시작·감시 시작) 이전 파일은 가져오지 않고, 알린 뒤 기준을 올린다', async () => {
    const dir = await tempDir();
    await put(dir, 'old.png', 'old', T0 - 60_000);
    await put(dir, 'same.png', 'same', T0);
    await put(dir, 'new.png', 'new', T0 + 5000);
    const { got, settle, onSince, w } = setup(dir);
    await settle();
    expect(got.map((f) => f.name)).toEqual(['new.png']);
    expect(onSince).toHaveBeenLastCalledWith(T0 + 5000);
    expect(w.since).toBe(T0 + 5000);
    // 한 번 알린 파일은 다시 알리지 않는다
    await settle();
    expect(got).toHaveLength(1);
  });

  it('한 번에 9장 이상이어도 빠짐없이, 오래된 것부터 나눠 보낸다', async () => {
    const dir = await tempDir();
    // 이름 순서(readdir)와 수정 시각 순서를 반대로 둔다: a가 가장 새 파일
    const names = Array.from({ length: 12 }, (_, i) => `${String.fromCharCode(97 + i)}.png`);
    for (const [i, n] of names.entries()) await put(dir, n, n, T0 + (12 - i) * 1000);
    const batches: BridgeWatchedFile[][] = [];
    const sinces: number[] = [];
    let clock = T0 + 10_000;
    const w = createScreenshotWatcher({
      dir,
      since: T0,
      pollMs: 0,
      stableMs: 500,
      now: () => clock,
      onFiles: (f) => batches.push(f),
      onSince: (t) => sinces.push(t),
    });
    await w.scan();
    clock += 1000;
    await w.scan();
    expect(batches.map((b) => b.map((f) => f.lastModified))).toEqual([
      Array.from({ length: 8 }, (_, i) => T0 + (i + 1) * 1000),
      Array.from({ length: 4 }, (_, i) => T0 + (i + 9) * 1000),
    ]);
    // 첫 묶음 뒤 기준 시각은 남은 파일(T0+9000)보다 앞이어야 한다
    expect(sinces).toEqual([T0 + 8000, T0 + 12_000]);
    expect(w.since).toBe(T0 + 12_000);
  });

  it('없는 폴더는 조용히 넘어간다', async () => {
    const { got, settle } = setup(join(await tempDir(), 'missing'));
    await settle();
    expect(got).toEqual([]);
  });
});

describe('IPC 등록', () => {
  function fakeSender(id = 1) {
    const sent: unknown[][] = [];
    let destroyed = false;
    let onDestroyed: (() => void) | null = null;
    const sender: WatchSender = {
      id,
      send: (...a: unknown[]) => void sent.push(a),
      isDestroyed: () => destroyed,
      once: (_e, fn) => (onDestroyed = fn),
    };
    return {
      sender,
      sent,
      destroy() {
        destroyed = true;
        onDestroyed?.();
      },
    };
  }

  it('폴더가 없으면 아무것도 하지 않고, 처음 켤 때 기준 시각을 저장한다', () => {
    vi.useFakeTimers();
    try {
      const handlers = new Map<string, (e: { sender: WatchSender }) => unknown>();
      let since: number | undefined;
      const stopAll = registerScreenshotWatchIpc((ch, fn) => handlers.set(ch, fn), {
        getDir: () => null,
        getSince: () => since,
        setSince: (t) => (since = t),
        now: () => T0,
      });
      expect([...handlers.keys()].sort()).toEqual(
        [IPC.folderWatchStart, IPC.folderWatchStop].sort(),
      );
      const s = fakeSender();
      handlers.get(IPC.folderWatchStart)!({ sender: s.sender });
      expect(since).toBeUndefined(); // 폴더가 없으면 기준도 정하지 않는다
      handlers.get(IPC.folderWatchStop)!({ sender: s.sender });
      expect(since).toBe(T0); // 끈 시각 이후 것만 다음에 가져온다
      stopAll();
    } finally {
      vi.useRealTimers();
    }
  });

  // 실제 시간으로 기다린다: 알림까지 최대 5초 + 닫힌 뒤 1.5초. 기본 제한(5초)보다 길게 잡는다.
  it('감시 중 새 파일을 그 화면에만 보내고, 화면이 닫히면 멈춘다', async () => {
    const dir = await tempDir();
    const handlers = new Map<string, (e: { sender: WatchSender }) => unknown>();
    let since: number | undefined;
    const stopAll = registerScreenshotWatchIpc((ch, fn) => handlers.set(ch, fn), {
      getDir: () => dir,
      getSince: () => since,
      setSince: (t) => (since = t),
      pollMs: 50,
    });
    await put(dir, 'before.png', 'b', Date.now() - 60_000);
    const s = fakeSender();
    handlers.get(IPC.folderWatchStart)!({ sender: s.sender });
    expect(since).toBeDefined();
    await put(dir, 'after.png', 'a', Date.now() + 1000);
    await vi.waitFor(
      () => {
        expect(s.sent.length).toBeGreaterThan(0);
      },
      { timeout: 5000, interval: 50 },
    );
    const [channel, files] = s.sent[0] as [string, BridgeWatchedFile[]];
    expect(channel).toBe(IPC.folderWatchFiles);
    expect(files.map((f) => f.name)).toEqual(['after.png']);
    s.destroy();
    await put(dir, 'later.png', 'l', Date.now() + 5000);
    await new Promise((r) => setTimeout(r, 1500));
    expect(s.sent).toHaveLength(1);
    stopAll();
  }, 15_000);
});
