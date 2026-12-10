import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { BackupSlice } from '@uma/schema';
import { createMemoryBackend } from './backend.ts';
import { BackupError, collectBackup, restoreBackup, storeBackupSlice } from './backup.ts';
import { defineStore } from './define.ts';
import { createStorage } from './storage.ts';

const owned = defineStore({
  name: 'demo',
  version: 1,
  schema: z.object({ ids: z.array(z.string()) }),
  defaults: () => ({ ids: [] }),
});
const items = defineStore({ kind: 'keyed', name: 'demo.items', version: 1, schema: z.number() });

async function setup() {
  const storage = createStorage(createMemoryBackend());
  await storage.register([owned, items]);
  const slice = storeBackupSlice(storage, { id: 'demo', title: '데모', stores: [owned, items] });
  return { storage, slice };
}

describe('백업 수집·복원', () => {
  it('왕복하면 그대로', async () => {
    const { storage, slice } = await setup();
    await storage.single(owned).set({ ids: ['1', '2'] });
    await storage.keyed(items).put('a', 7);

    const backup = await collectBackup([slice], { now: new Date('2026-12-10T15:30:00Z') });
    expect(backup.manifest.createdDateKst).toBe('2026-12-11');
    expect(backup.manifest.slices).toEqual([
      { id: 'demo', title: '데모', version: 1, mediaCount: 0 },
    ]);

    await storage.single(owned).reset();
    await storage.keyed(items).clear();

    const report = await restoreBackup([slice], backup);
    expect(report).toEqual({ restored: ['demo'], unknown: [] });
    expect(await storage.single(owned).get()).toEqual({ ids: ['1', '2'] });
    expect(await storage.keyed(items).get('a')).toBe(7);
  });

  it('부분 내보내기', async () => {
    const { slice } = await setup();
    const other: BackupSlice = { ...slice, id: 'other', title: '다른 것' };
    const b = await collectBackup([slice, other], { only: ['other'] });
    expect([...b.payloads.keys()]).toEqual(['other']);
  });

  it('더 새 버전 slice가 섞여 있으면 아무것도 바꾸지 않는다', async () => {
    const { storage, slice } = await setup();
    await storage.single(owned).set({ ids: ['keep'] });
    const backup = await collectBackup([slice]);
    backup.manifest.slices.push({ id: 'future', title: '미래', version: 9, mediaCount: 0 });
    backup.payloads.set('future', { version: 9, data: {} });
    const future: BackupSlice = { ...slice, id: 'future', title: '미래', version: 1 };
    await storage.single(owned).set({ ids: ['changed'] });
    await expect(restoreBackup([slice, future], backup)).rejects.toBeInstanceOf(BackupError);
    expect(await storage.single(owned).get()).toEqual({ ids: ['changed'] });
  });

  it('모르는 기능은 건너뛰고 알려 준다', async () => {
    const { slice } = await setup();
    const backup = await collectBackup([slice]);
    expect(await restoreBackup([], backup)).toEqual({ restored: [], unknown: ['demo'] });
  });

  it('다른 형식 파일은 거부', async () => {
    await expect(
      restoreBackup([], { manifest: { format: 'x' } as never, payloads: new Map() }),
    ).rejects.toThrow('인자 공방 백업 파일이 아닙니다');
  });
});
