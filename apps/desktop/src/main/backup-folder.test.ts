import { mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createBackupFolder, isAllowedBackupName } from './backup-folder.ts';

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
});
