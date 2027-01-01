import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type * as NodeFs from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFIG_FILE, loadConfig, parseConfig, saveConfig } from './config.ts';
import { checkDataTarget, DATA_MARKER, resolveDataDir, startupDataDir } from './locations.ts';

/** 켜면 복사가 일부만 된 채 실패한다(디스크 공간 부족 흉내) */
const disk = vi.hoisted(() => ({ full: false, denied: '', hidden: '', code: 'EACCES' }));
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof NodeFs>();
  const cpSync: typeof fs.cpSync = (from, to, opts) => {
    fs.cpSync(from, to, opts);
    if (!disk.full) return;
    fs.rmSync(`${String(to)}/IndexedDB/db.ldb`);
    throw new Error('ENOSPC: no space left on device');
  };
  /** denied와 같은 폴더는 읽을 권한이 없다(root로 돌리는 시험은 권한으로 막을 수 없어 흉내 낸다) */
  const deny = (op: string, path: string) =>
    Object.assign(new Error(`${disk.code}: permission denied, ${op} '${path}'`), {
      code: disk.code,
    });
  const readdirSync = ((path: string) => {
    if (path === disk.denied) throw deny('scandir', path);
    return fs.readdirSync(path);
  }) as typeof fs.readdirSync;
  /** hidden과 같은 폴더는 있는지조차 볼 권한이 없다. existsSync는 이때 없다고 답한다 */
  const lstatSync = ((path: string) => {
    if (path === disk.hidden) throw deny('lstat', path);
    return fs.lstatSync(path);
  }) as typeof fs.lstatSync;
  const statSync = ((path: string) => {
    if (path === disk.hidden) throw deny('stat', path);
    return fs.statSync(path);
  }) as typeof fs.statSync;
  const existsSync: typeof fs.existsSync = (path) => path !== disk.hidden && fs.existsSync(path);
  return { ...fs, cpSync, readdirSync, lstatSync, statSync, existsSync };
});

let tmp: string;
let base: string;
beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'uma-loc-'));
  base = join(tmp, 'base');
  mkdirSync(base);
});
afterEach(() => {
  disk.full = false;
  disk.denied = '';
  disk.hidden = '';
  disk.code = 'EACCES';
  rmSync(tmp, { recursive: true, force: true });
});

describe('데스크톱 설정 파일', () => {
  it('잘못된 값은 버리고 기본값', () => {
    expect(parseConfig(null)).toEqual({ updateChannel: 'stable' });
    expect(
      parseConfig({ updateChannel: 'nightly', dataDir: 'relative/x', backupDir: 3, extra: 1 }),
    ).toEqual({ updateChannel: 'stable' });
    const abs = join(tmp, 'd');
    expect(parseConfig({ updateChannel: 'beta', dataDir: abs })).toEqual({
      updateChannel: 'beta',
      dataDir: abs,
    });
  });
  it('저장했다 다시 읽기, 깨진 파일은 기본값', () => {
    const f = join(base, CONFIG_FILE);
    expect(loadConfig(f)).toEqual({ updateChannel: 'stable' });
    saveConfig(f, { updateChannel: 'beta', backupDir: tmp });
    expect(loadConfig(f)).toEqual({ updateChannel: 'beta', backupDir: tmp });
    writeFileSync(f, '{oops');
    expect(loadConfig(f)).toEqual({ updateChannel: 'stable' });
  });
});

describe('데이터 폴더 고르기', () => {
  it('비었거나 없거나 표식이 있는 폴더만', () => {
    expect(checkDataTarget(join(tmp, 'new'), base)).toBe('ok');
    expect(checkDataTarget(base, base)).toBe('same');
    expect(checkDataTarget(join(base, 'sub'), base)).toBe('nested');
    expect(checkDataTarget(tmp, base)).toBe('nested');
    expect(checkDataTarget('rel', base)).toBe('not-absolute');
    const full = join(tmp, 'full');
    mkdirSync(full);
    writeFileSync(join(full, 'a.txt'), 'x');
    expect(checkDataTarget(full, base)).toBe('not-empty');
    writeFileSync(join(full, DATA_MARKER), '');
    expect(checkDataTarget(full, base)).toBe('ok');
  });
});

describe('시작 때 데이터 폴더 옮기기', () => {
  it('옮길 것이 없으면 그대로', () => {
    expect(resolveDataDir(base, { updateChannel: 'stable' })).toEqual({
      dataDir: base,
      config: { updateChannel: 'stable' },
      changed: false,
    });
  });
  it('복사하고 잠금·설정 파일은 빼며 원본은 남긴다', () => {
    mkdirSync(join(base, 'IndexedDB'));
    writeFileSync(join(base, 'IndexedDB', 'db.ldb'), 'data');
    writeFileSync(join(base, 'SingletonLock'), '');
    writeFileSync(join(base, CONFIG_FILE), '{}');
    writeFileSync(join(base, 'ai-keys.json'), '{}');
    writeFileSync(join(base, 'ai-keys.json.tmp'), '{}');
    const to = join(tmp, 'moved');
    const r = resolveDataDir(base, { updateChannel: 'stable', pendingDataDir: to });
    expect(r.error).toBeUndefined();
    expect(r.dataDir).toBe(to);
    expect(r.config).toEqual({ updateChannel: 'stable', dataDir: to });
    expect(r.moved).toEqual({ from: base, to, copied: true });
    expect(readFileSync(join(to, 'IndexedDB', 'db.ldb'), 'utf8')).toBe('data');
    expect(existsSync(join(to, 'SingletonLock'))).toBe(false);
    expect(existsSync(join(to, CONFIG_FILE))).toBe(false);
    expect(existsSync(join(to, 'ai-keys.json'))).toBe(false);
    expect(existsSync(join(to, 'ai-keys.json.tmp'))).toBe(false); // 쓰다 꺼지면 남는다(D456)
    expect(existsSync(join(to, DATA_MARKER))).toBe(true);
    expect(existsSync(join(base, 'IndexedDB', 'db.ldb'))).toBe(true);
  });
  it('예전 데이터 폴더로 돌아가면 복사하지 않고 기본 폴더면 dataDir을 지운다', () => {
    writeFileSync(join(base, DATA_MARKER), '');
    const cur = join(tmp, 'cur');
    mkdirSync(cur);
    const r = resolveDataDir(base, { updateChannel: 'beta', dataDir: cur, pendingDataDir: base });
    expect(r.dataDir).toBe(base);
    expect(r.config).toEqual({ updateChannel: 'beta' });
    expect(r.moved?.copied).toBe(false);
  });
  it('쓸 수 없는 폴더면 옮기지 않고 예약만 지운다', () => {
    const full = join(tmp, 'full');
    mkdirSync(full);
    writeFileSync(join(full, 'a.txt'), 'x');
    const r = resolveDataDir(base, { updateChannel: 'stable', pendingDataDir: full });
    expect(r.dataDir).toBe(base);
    expect(r.config).toEqual({ updateChannel: 'stable' });
    expect(r.error).toContain('not-empty');
    // 원래 있던 사용자의 파일은 '복사하다 만 파일'이 아니다
    expect(r.failed).toEqual({ to: full, leftover: false });
  });
});

describe('옮기다 실패한 폴더(D286)', () => {
  const cfg = (to: string) => ({ updateChannel: 'stable' as const, pendingDataDir: to });
  beforeEach(() => {
    mkdirSync(join(base, 'IndexedDB'));
    writeFileSync(join(base, 'IndexedDB', 'db.ldb'), 'data');
    writeFileSync(join(base, 'IndexedDB', 'log'), 'log');
    writeFileSync(join(base, DATA_MARKER), ''); // 앱이 시작할 때마다 남긴다
  });

  it('반만 복사된 폴더를 다시 골라도 그 폴더로 넘어가지 않고, 파일은 지우지 않는다', () => {
    const to = join(tmp, 'moved');
    disk.full = true;
    const first = resolveDataDir(base, cfg(to));
    expect(first.dataDir).toBe(base);
    expect(first.error).toContain('ENOSPC');
    expect(existsSync(join(to, 'IndexedDB', 'log'))).toBe(true);
    expect(first.failed).toEqual({ to, leftover: true });

    disk.full = false;
    expect(checkDataTarget(to, base)).toBe('incomplete');
    const again = resolveDataDir(base, cfg(to));
    expect(again.dataDir).toBe(base);
    expect(again.config).toEqual({ updateChannel: 'stable' });
    expect(again.error).toContain('incomplete');
    expect(again.failed).toEqual({ to, leftover: true });
    expect(existsSync(join(to, 'IndexedDB', 'log'))).toBe(true);
  });

  it('남은 파일을 지우고 다시 고르면 처음부터 옮긴다', () => {
    const to = join(tmp, 'moved');
    disk.full = true;
    resolveDataDir(base, cfg(to));
    disk.full = false;
    rmSync(to, { recursive: true });
    mkdirSync(to);
    const r = resolveDataDir(base, cfg(to));
    expect(r.dataDir).toBe(to);
    expect(readFileSync(join(to, 'IndexedDB', 'db.ldb'), 'utf8')).toBe('data');
    expect(checkDataTarget(to, base)).toBe('ok'); // 다 옮겼으면 예전 데이터 폴더로 고를 수 있다
  });
});

describe('읽을 수 없는 폴더(D415)', () => {
  const kinds: Record<string, (to: string) => void> = {
    '일반 파일': (to) => writeFileSync(to, 'x'),
    '읽을 권한 없음': (to) => {
      mkdirSync(to);
      disk.denied = to;
    },
    '표식은 있지만 목록을 읽을 수 없음': (to) => {
      mkdirSync(to);
      writeFileSync(join(to, DATA_MARKER), '');
      disk.denied = to;
    },
    '있는지 볼 권한 없음(EACCES)': (to) => void (disk.hidden = to),
    '있는지 볼 권한 없음(EPERM)': (to) => {
      disk.hidden = to;
      disk.code = 'EPERM';
    },
    // Windows에서는 권한 없이 만들 수 있는 정션이 된다
    '깨진 링크': (to) => symlinkSync(join(tmp, 'gone'), to, 'junction'),
  };
  it.each(Object.keys(kinds))('%s: 원래 폴더로 켜고 예약을 지운다', (kind) => {
    const to = join(tmp, 'locked');
    kinds[kind]!(to);
    expect(checkDataTarget(to, base)).toBe('unreadable');
    const r = resolveDataDir(base, { updateChannel: 'stable', pendingDataDir: to });
    expect(r).toMatchObject({
      dataDir: base,
      config: { updateChannel: 'stable' },
      changed: true,
      failed: { to, leftover: false },
    });
    expect(r.config).not.toHaveProperty('pendingDataDir');
    expect(r.error).toContain('unreadable');
  });

  it('읽을 수 있는 폴더를 가리키는 링크는 그대로 쓴다', () => {
    const real = join(tmp, 'real');
    mkdirSync(real);
    const to = join(tmp, 'link');
    symlinkSync(real, to, 'junction');
    expect(checkDataTarget(to, base)).toBe('ok');
  });
});

describe('두 번째 인스턴스', () => {
  it('잠금을 못 얻으면 예약된 이동을 하지 않고 설정도 그대로 둔다', () => {
    mkdirSync(join(base, 'IndexedDB'));
    writeFileSync(join(base, 'IndexedDB', 'db.ldb'), 'data');
    const to = join(tmp, 'moved');
    const cfg = { updateChannel: 'stable' as const, pendingDataDir: to };
    const r = startupDataDir(base, cfg, false);
    expect(r).toEqual({ dataDir: base, config: cfg, changed: false });
    expect(existsSync(to)).toBe(false);
    // 첫 인스턴스는 옮긴다
    expect(startupDataDir(base, cfg, true).dataDir).toBe(to);
    expect(existsSync(join(to, 'IndexedDB', 'db.ldb'))).toBe(true);
  });
});
