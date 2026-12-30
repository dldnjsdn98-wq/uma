import { watch as fsWatch, constants, type FSWatcher } from 'node:fs';
import { lstat, open, readdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { IPC, type BridgeWatchedFile } from '@uma/platform/bridge';
import { fileTypeOf } from './file-types.ts';

/**
 * 스크린샷 폴더 자동 가져오기(T10b, Platform.folderWatch)의 main 쪽.
 * - 폴더는 렌더러에서 받지 않는다: T17 폴더 설정(screenshots, 대화상자로 고른 것)을 getDir()로 읽는다.
 * - 그 폴더 **바로 아래** 일반 파일만 본다(하위 폴더·심볼릭 링크 제외). 확장자 png·jpg·jpeg·webp, 30MB 이하.
 * - 쓰기가 끝날 때까지 기다린다: 크기·수정 시각이 일정 시간 넘게 그대로일 때만 읽는다.
 * - 기준 시각(since) 이후에 수정된 파일만 알린다. 기준 시각은 처음 감시를 시작한 때·폴더를 바꾼 때·
 *   감시를 끈 때로 정하고, 알릴 때마다 마지막 파일의 수정 시각으로 올린다.
 * - 렌더러에는 이름·바이트·수정 시각만 넘긴다(경로 없음).
 */

/** 폴더 자동 가져오기가 받는 확장자(형식은 열기 대화상자와 같은 표 `fileTypeOf`에서) */
const SCREENSHOT_EXTS: Readonly<Record<string, string>> = Object.fromEntries(
  ['.png', '.jpg', '.jpeg', '.webp'].map((ext) => [ext, fileTypeOf(`file${ext}`)]),
);
/** 한 장 상한 */
export const MAX_SCREENSHOT_BYTES = 30 * 1024 * 1024;
/** 크기가 이 시간 동안 바뀌지 않으면 쓰기가 끝난 것으로 본다 */
const STABLE_MS = 800;
/** 한 번에 읽어 보내는 장 수(나머지는 다음 검사에) */
const BATCH = 8;

/** 폴더 바로 아래 파일 이름으로 쓸 수 있고 확장자가 맞으면 MIME 형식, 아니면 null */
export function screenshotType(name: string): string | null {
  if (!name || name.startsWith('.') || /[\\/]/.test(name) || name.includes('\0')) return null;
  return SCREENSHOT_EXTS[extname(name).toLowerCase()] ?? null;
}

export interface ScreenshotWatcherOptions {
  dir: string;
  /** 이 시각(ms) 이하에 수정된 파일은 알리지 않는다 */
  since: number;
  onFiles(files: BridgeWatchedFile[]): void;
  /** 기준 시각이 올라갈 때(설정에 저장) */
  onSince?(since: number): void;
  onError?(message: string): void;
  now?: () => number;
  /** 주기 검사 간격(ms). 0이면 타이머·fs.watch 없이 scan()을 직접 부른다(테스트) */
  pollMs?: number;
  stableMs?: number;
}

export interface ScreenshotWatcher {
  /** 폴더를 한 번 살핀다(동시에 부르면 앞 검사가 끝난 뒤 한 번 더) */
  scan(): Promise<void>;
  /** 폴더 변경 알림: 걸러낸 파일이라도 다음 검사에서 다시 본다. 이름을 모르면(null) 모두 */
  changed(name: string | null): void;
  close(): void;
  readonly since: number;
}

interface Seen {
  size: number;
  mtimeMs: number;
  at: number;
}

/** 쓰기가 끝나 읽어도 되는 파일 */
interface ReadyFile {
  name: string;
  type: string;
  seen: Seen;
}

const NOFOLLOW = (constants as { O_NOFOLLOW?: number }).O_NOFOLLOW ?? 0;

/** 파일을 읽는다. 링크로 바뀌었거나 크기가 달라졌으면 null(다음 검사에서 다시 본다) */
async function readStable(path: string, expect: Seen): Promise<ArrayBuffer | null> {
  const fh = await open(path, constants.O_RDONLY | NOFOLLOW);
  try {
    const s = await fh.stat();
    if (!s.isFile() || s.size !== expect.size || s.mtimeMs !== expect.mtimeMs) return null;
    if (s.size > MAX_SCREENSHOT_BYTES) return null;
    const buf = Buffer.alloc(s.size);
    let off = 0;
    while (off < s.size) {
      const { bytesRead } = await fh.read(buf, off, s.size - off, off);
      if (bytesRead === 0) return null;
      off += bytesRead;
    }
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  } finally {
    await fh.close();
  }
}

export function createScreenshotWatcher(opts: ScreenshotWatcherOptions): ScreenshotWatcher {
  const now = opts.now ?? Date.now;
  const pollMs = opts.pollMs ?? 2000;
  const stableMs = opts.stableMs ?? STABLE_MS;
  let since = opts.since;
  /** 이미 알린 이름. 나중에 건드려도(동기화·태그 편집 등) 두 번 보내지 않는다 */
  const sent = new Set<string>();
  /** 걸러낸 이름. 바뀌었다는 알림이 올 때까지 다시 stat하지 않는다 */
  const skipped = new Set<string>();
  /**
   * 알림이 온 이름. 바로 skipped에서 빼면 진행 중인 검사가 옛 시각으로 다시 넣을 수 있어 다음 검사 때 뺀다.
   * 같은 이름으로 덮어쓴 파일과, 처음에 기준 시각 이전으로 보였다가(파일 시스템 시계는 몇 ms 늦다)
   * 이어서 쓰인 파일을 잡는다.
   */
  const touched = new Set<string>();
  /** 보냈지만 아직 기준 시각에 반영하지 못한 수정 시각(더 이른 파일이 남아 있어서) */
  let ahead: number[] = [];
  let recheckAll = false;
  /** 쓰기 중일 수 있는 파일의 마지막 관찰 */
  const pending = new Map<string, Seen>();
  let closed = false;
  let running: Promise<void> | null = null;
  let again = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let watcher: FSWatcher | null = null;

  const fail = (msg: string) => opts.onError?.(msg);

  /** 폴더 바로 아래 일반 파일 이름. 읽지 못하면 null(폴더가 없는 것은 조용히) */
  async function listNames(): Promise<string[] | null> {
    try {
      const entries = await readdir(opts.dir, { withFileTypes: true });
      return entries.filter((e) => e.isFile()).map((e) => e.name);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') fail(`폴더 읽기 실패: ${String(e)}`);
      return null;
    }
  }

  /** 새 파일 중 쓰기가 끝난 것. 아직 쓰는 중이면 pending에 적어 두고 다음 검사에서 다시 본다 */
  async function findReady(names: string[]): Promise<ReadyFile[]> {
    const ready: ReadyFile[] = [];
    for (const name of names) {
      if (closed) break;
      if (sent.has(name) || skipped.has(name)) continue;
      const type = screenshotType(name);
      if (!type) {
        skipped.add(name);
        continue;
      }
      const s = await lstat(join(opts.dir, name)).catch(() => null);
      if (!s) continue;
      if (!s.isFile() || s.mtimeMs <= since || s.size > MAX_SCREENSHOT_BYTES) {
        skipped.add(name);
        continue;
      }
      const t = now();
      const prev = pending.get(name);
      if (!prev || prev.size !== s.size || prev.mtimeMs !== s.mtimeMs)
        pending.set(name, { size: s.size, mtimeMs: s.mtimeMs, at: t });
      else if (s.size > 0 && t - prev.at >= stableMs) ready.push({ name, type, seen: prev });
    }
    return ready;
  }

  /** 오래된 것부터 읽어 알리고 기준 시각을 올린다 */
  async function sendReady(ready: ReadyFile[]): Promise<void> {
    // 오래된 것부터 BATCH장만 보낸다. 남은 파일은 다음 검사에서 보낸다.
    ready.sort((a, b) => a.seen.mtimeMs - b.seen.mtimeMs || a.name.localeCompare(b.name));
    const batch = ready.slice(0, BATCH);
    if (ready.length > BATCH) again = true; // 남은 것은 이어서 바로 한 번 더

    const files: BridgeWatchedFile[] = [];
    /** 아직 못 보낸 파일 중 가장 이른 수정 시각 */
    let waitingFrom = Infinity;
    for (const { name, type, seen } of batch) {
      if (closed) return;
      const data = await readStable(join(opts.dir, name), seen).catch(() => null);
      pending.delete(name);
      if (!data) {
        waitingFrom = Math.min(waitingFrom, seen.mtimeMs);
        continue; // 바뀌었으면 다음 검사에서 처음부터
      }
      sent.add(name);
      files.push({ name, type, data, lastModified: Math.round(seen.mtimeMs) });
      ahead.push(seen.mtimeMs);
    }
    if (closed) return;
    if (files.length) opts.onFiles(files);

    // 기준 시각은 남은 파일(다음 묶음, 쓰기 중, 읽지 못함)보다 앞에 둔다. 그러지 않으면 `mtimeMs <= since`로
    // 영영 빠진다. 빈 파일은 내용이 쓰이면 수정 시각도 바뀌므로 기다리지 않는다.
    for (const s of pending.values())
      if (s.size > 0) waitingFrom = Math.min(waitingFrom, s.mtimeMs);
    const latest = Math.max(since, ...ahead.filter((t) => t < waitingFrom));
    if (latest > since) {
      since = latest;
      ahead = ahead.filter((t) => t > since);
      opts.onSince?.(since);
    }
  }

  function changed(name: string | null): void {
    if (name === null) recheckAll = true;
    else touched.add(name);
  }

  async function scanOnce(): Promise<void> {
    if (recheckAll) skipped.clear();
    for (const name of touched) skipped.delete(name);
    touched.clear();
    recheckAll = false;
    const names = await listNames();
    if (!names) return;
    const present = new Set(names);
    for (const name of pending.keys()) if (!present.has(name)) pending.delete(name);
    const ready = await findReady(names);
    if (!closed) await sendReady(ready);
  }

  function scan(): Promise<void> {
    if (closed) return Promise.resolve();
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      try {
        do {
          again = false;
          await scanOnce();
        } while (again && !closed);
      } finally {
        running = null;
        schedule();
      }
    })();
    return running;
  }

  function schedule(delay = pending.size ? Math.min(pollMs, stableMs) : pollMs): void {
    if (closed || pollMs <= 0) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void scan();
    }, delay);
  }

  if (pollMs > 0) {
    try {
      // 하위 폴더는 보지 않는다(recursive 끔). 알림을 놓쳐도 주기 검사가 잡는다.
      watcher = fsWatch(opts.dir, { persistent: false }, (_event, name) => {
        changed(name);
        schedule(150);
      });
      watcher.on('error', () => {
        watcher?.close();
        watcher = null;
      });
    } catch {
      watcher = null; // 폴더가 없을 수 있다: 주기 검사만
    }
    void scan();
  }

  return {
    scan,
    changed,
    close() {
      closed = true;
      if (timer) clearTimeout(timer);
      watcher?.close();
    },
    get since() {
      return since;
    },
  };
}

// ── IPC ─────────────────────────────────────────────────────────────────────

/** 보낸 쪽 화면(Electron WebContents 중 쓰는 부분) */
export interface WatchSender {
  readonly id: number;
  send(channel: string, ...args: unknown[]): void;
  isDestroyed(): boolean;
  once(event: 'destroyed', listener: () => void): unknown;
}

export interface ScreenshotWatchDeps {
  /** 설정된 스크린샷 폴더(대화상자로 고른 것) */
  getDir(): string | null;
  /** 저장된 기준 시각 */
  getSince(): number | undefined;
  setSince(ms: number): void;
  log?(level: 'info' | 'warn' | 'error', message: string): void;
  now?: () => number;
  pollMs?: number;
}

export type RegisterWatchHandler = (
  channel: string,
  fn: (event: { sender: WatchSender }) => unknown,
) => void;

/**
 * main에서 한 줄로 등록한다. 화면마다 감시 하나. 폴더 설정이 바뀌면 다음 검사 때 새 폴더로 옮긴다.
 * 돌려준 함수는 모든 감시를 멈춘다(앱 종료 때).
 */
export function registerScreenshotWatchIpc(
  register: RegisterWatchHandler,
  deps: ScreenshotWatchDeps,
): () => void {
  const now = deps.now ?? Date.now;
  const pollMs = deps.pollMs ?? 2000;
  const active = new Map<number, { stop(): void }>();

  /** 기준 시각: 저장된 값이 없으면 지금(처음 켠 때 이전 파일은 가져오지 않는다) */
  const sinceNow = () => {
    let s = deps.getSince();
    if (s === undefined) {
      s = now();
      deps.setSince(s);
    }
    return s;
  };

  function start(sender: WatchSender) {
    active.get(sender.id)?.stop();
    let dir: string | null = null;
    let w: ScreenshotWatcher | null = null;
    let stopped = false;
    // 폴더 설정 변경을 따라간다(설정 화면에서 바꾸면 곧 새 폴더를 본다).
    const follow = setInterval(() => sync(), Math.max(pollMs, 1000));
    function sync() {
      if (stopped) return;
      if (sender.isDestroyed()) return stop();
      const next = deps.getDir();
      if (next === dir) return;
      w?.close();
      w = null;
      dir = next;
      if (!dir) return;
      w = createScreenshotWatcher({
        dir,
        since: sinceNow(),
        now,
        pollMs,
        onFiles: (files) => {
          if (!sender.isDestroyed()) sender.send(IPC.folderWatchFiles, files);
        },
        onSince: (s) => deps.setSince(s),
        onError: (m) => deps.log?.('warn', `스크린샷 폴더: ${m}`),
      });
    }
    function stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(follow);
      w?.close();
      if (active.get(sender.id)?.stop === stop) active.delete(sender.id);
    }
    active.set(sender.id, { stop });
    sender.once('destroyed', stop);
    sync();
  }

  register(IPC.folderWatchStart, (e) => {
    start(e.sender);
  });
  register(IPC.folderWatchStop, (e) => {
    const a = active.get(e.sender.id);
    if (!a) return;
    a.stop();
    // 꺼 둔 동안 생긴 파일은 다음에 켤 때 가져오지 않는다.
    deps.setSince(now());
  });
  return () => {
    for (const a of [...active.values()]) a.stop();
  };
}
