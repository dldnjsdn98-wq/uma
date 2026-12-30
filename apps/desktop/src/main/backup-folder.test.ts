import type * as NodeFs from 'node:fs/promises';
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createBackupFolder, isAllowedBackupName } from './backup-folder.ts';

/** 켜면 앞부분만 쓰고 실패한다(디스크 공간 부족 흉내) */
const disk = vi.hoisted(() => ({ full: false }));
vi.mock('node:fs/promises', async (importOriginal) => {
  const fs = await importOriginal<typeof NodeFs>();
  const writeFile = async (path: string, body: Uint8Array, opts?: { flush?: boolean }) => {
    await fs.writeFile(path, disk.full ? body.slice(0, 1) : body, opts);
    if (disk.full) throw new Error('ENOSPC: no space left on device');
  };
  return { ...fs, writeFile };
});

const data = new TextEncoder().encode('zip').buffer;

describe('자동 백업 폴더', () => {
  it('이름 검사: 폴더 바로 아래 .zip만', () => {
    expect(isAllowedBackupName('인자공방-자동백업-2026-12-10.zip')).toBe(true);
    for (const bad of [
      'a.txt',
      '../a.zip',
      'sub/a.zip',
      'a\\b.zip',
      '.zip',
      'C:a.zip',
      '',
      'a..zip',
      3,
    ])
      expect(isAllowedBackupName(bad)).toBe(false);
  });

  it('폴더가 설정되지 않았으면 BACKUP_FOLDER_UNSET', async () => {
    const f = createBackupFolder(() => null);
    await expect(f.list()).rejects.toThrow('BACKUP_FOLDER_UNSET');
    await expect(f.write({ name: 'a.zip', data })).rejects.toThrow('BACKUP_FOLDER_UNSET');
  });

  it('쓰기·목록·지우기는 .zip만', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'uma-backup-'));
    await mkdir(join(dir, 'sub.zip'));
    await writeFile(join(dir, 'keep.txt'), 'x');
    const f = createBackupFolder(() => dir);
    await f.write({ name: 'a.zip', data });
    await expect(f.write({ name: '../escape.zip', data })).rejects.toThrow('파일 이름');
    expect((await f.list()).map((x) => x.name)).toEqual(['a.zip']); // 폴더 sub.zip 제외
    await expect(f.remove({ name: 'keep.txt' })).rejects.toThrow('파일 이름');
    await f.remove({ name: 'a.zip' });
    expect((await readdir(dir)).sort()).toEqual(['keep.txt', 'sub.zip']);
  });

  it('쓰다 실패해도 같은 이름의 앞 백업은 그대로고, 쓰던 파일을 남기지 않는다(D288)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'uma-backup-'));
    const f = createBackupFolder(() => dir);
    await f.write({ name: 'a.zip', data });
    disk.full = true;
    try {
      await expect(
        f.write({ name: 'a.zip', data: new TextEncoder().encode('new').buffer }),
      ).rejects.toThrow('ENOSPC');
    } finally {
      disk.full = false;
    }
    expect(await readFile(join(dir, 'a.zip'), 'utf8')).toBe('zip');
    expect(await readdir(dir)).toEqual(['a.zip']);
    await f.write({ name: 'a.zip', data: new TextEncoder().encode('new').buffer });
    expect(await readFile(join(dir, 'a.zip'), 'utf8')).toBe('new');
  });

  it('같은 이름을 겹쳐 써도 오류 없이 온전한 파일 하나만 남는다(D427)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'uma-backup-'));
    const f = createBackupFolder(() => dir);
    const bodies = ['a', 'b', 'c'].map((c) => c.repeat(2_000_000));
    const writes = bodies.map((b) =>
      f.write({ name: 'a.zip', data: new TextEncoder().encode(b).buffer }),
    );
    // 쓰는 중의 임시 파일은 목록에 나오지 않는다
    expect((await f.list()).every((x) => x.name === 'a.zip')).toBe(true);
    await Promise.all(writes);
    expect(await readdir(dir)).toEqual(['a.zip']);
    expect(bodies.includes(await readFile(join(dir, 'a.zip'), 'utf8'))).toBe(true);
  });
});
