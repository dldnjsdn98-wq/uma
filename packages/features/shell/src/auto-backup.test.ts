import { describe, expect, it } from 'vitest';
import type { BackupSlice } from '@uma/schema';
import type { PlatformBackupFolder } from '@uma/platform';
import { filesToPrune, isAutoBackupDue, runAutoBackup } from './auto-backup.ts';

const base = { auto: true, intervalDays: 1 as const, keep: 2, lastAutoAt: null };

describe('자동 백업', () => {
  it('때가 되었는지', () => {
    const now = new Date('2026-12-10T12:00:00Z');
    expect(isAutoBackupDue({ ...base, auto: false }, now)).toBe(false);
    expect(isAutoBackupDue(base, now)).toBe(true);
    expect(isAutoBackupDue({ ...base, lastAutoAt: '2026-12-10T00:00:00Z' }, now)).toBe(false);
    expect(isAutoBackupDue({ ...base, lastAutoAt: '2026-12-09T12:00:00Z' }, now)).toBe(true);
    expect(
      isAutoBackupDue({ ...base, intervalDays: 7, lastAutoAt: '2026-12-05T12:00:00Z' }, now),
    ).toBe(false);
  });

  it('오래된 자동 백업만 지운다', () => {
    expect(
      filesToPrune(
        [
          { name: '인자공방-자동백업-2026-12-08.zip', modifiedAt: 8 },
          { name: '인자공방-자동백업-2026-12-10.zip', modifiedAt: 10 },
          { name: '인자공방-백업-2026-12-01.zip', modifiedAt: 1 },
          { name: '인자공방-자동백업-2026-12-09.zip', modifiedAt: 9 },
        ],
        2,
      ),
    ).toEqual(['인자공방-자동백업-2026-12-08.zip']);
  });

  it('쓰고 정리한다', async () => {
    const files = new Map<string, number>([
      ['인자공방-자동백업-2026-12-01.zip', 1],
      ['인자공방-자동백업-2026-12-02.zip', 2],
    ]);
    const folder: PlatformBackupFolder = {
      write: async (name) => void files.set(name, 100),
      list: async () => [...files].map(([name, modifiedAt]) => ({ name, modifiedAt })),
      remove: async (name) => void files.delete(name),
    };
    const slice: BackupSlice = {
      id: 'demo',
      title: '데모',
      version: 1,
      export: async () => ({ version: 1, data: { a: 1 } }),
      import: async () => {},
    };
    const name = await runAutoBackup(folder, [slice], 2, new Date('2026-12-10T00:00:00Z'));
    expect(name).toBe('인자공방-자동백업-2026-12-10.zip');
    expect([...files.keys()].sort()).toEqual([
      '인자공방-자동백업-2026-12-02.zip',
      '인자공방-자동백업-2026-12-10.zip',
    ]);
  });

  it('겹쳐 불러도 하나씩 돌고, 앞의 것이 실패해도 다음 것은 돈다(D427)', async () => {
    let writing = 0;
    let most = 0;
    let fail = true;
    const files = new Set<string>();
    const folder: PlatformBackupFolder = {
      write: async (name) => {
        most = Math.max(most, ++writing);
        await new Promise((r) => setTimeout(r, 5));
        writing--;
        if (fail) {
          fail = false;
          throw new Error('디스크 오류');
        }
        files.add(name);
      },
      list: async () => [...files].map((name) => ({ name, modifiedAt: 1 })),
      remove: async (name) => void files.delete(name),
    };
    const run = () => runAutoBackup(folder, [], 2, new Date('2026-12-10T00:00:00Z'));
    const results = await Promise.allSettled([run(), run(), run()]);
    expect(results.map((r) => r.status)).toEqual(['rejected', 'fulfilled', 'fulfilled']);
    expect(most).toBe(1);
    expect([...files]).toEqual(['인자공방-자동백업-2026-12-10.zip']);
  });
});
