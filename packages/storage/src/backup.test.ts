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

describe('복원 중 형식 오류', () => {
  it('slice 안 두 번째 store가 틀려도 첫 store를 바꾸지 않는다', async () => {
    const { storage, slice } = await setup();
    await storage.single(owned).set({ ids: ['keep'] });
    const payload = await slice.export();
    const data = payload.data as Record<string, { version: number; entries: [string, unknown][] }>;
    data['demo']!.entries = [['', { ids: ['new'] }]];
    // 키가 잘못된 항목(null)은 그 slice 전체를 거부한다
    data['demo.items']!.entries = [
      ['ok', 1],
      [null as unknown as string, 2],
    ];
    await expect(slice.import(payload)).rejects.toThrow('키');
    expect(await storage.single(owned).get()).toEqual({ ids: ['keep'] });
  });

  it('keyed store의 형식이 틀린 항목 하나는 건너뛰고 나머지는 복원한다', async () => {
    const { storage, slice } = await setup();
    await storage.keyed(items).put('old', 9);
    const payload = await slice.export();
    const data = payload.data as Record<string, { version: number; entries: [string, unknown][] }>;
    data['demo.items']!.entries = [
      ['a', 1],
      ['x', '숫자 아님'],
      ['b', 2],
    ];
    await slice.import(payload);
    expect(await storage.keyed(items).list()).toEqual([
      { id: 'a', value: 1 },
      { id: 'b', value: 2 },
    ]);
  });

  it('single store 키가 SINGLE_KEY가 아니거나 같은 키가 두 번이면 거부', async () => {
    const { storage, slice } = await setup();
    await storage.single(owned).set({ ids: ['keep'] });
    const payload = await slice.export();
    const data = payload.data as Record<string, { version: number; entries: [string, unknown][] }>;
    data['demo']!.entries = [['wrong', { ids: ['x'] }]];
    await expect(slice.import(payload)).rejects.toThrow();
    data['demo']!.entries = [['', { ids: ['x'] }]];
    data['demo.items']!.entries = [
      ['a', 1],
      ['a', 2],
    ];
    await expect(slice.import(payload)).rejects.toThrow('두 번');
    expect(await storage.single(owned).get()).toEqual({ ids: ['keep'] });
  });

  it('내보낼 때 형식이 깨진 항목은 빼서 백업 전체가 막히지 않게 한다', async () => {
    const { storage, slice } = await setup();
    await storage.keyed(items).put('a', 1);
    await storage.backend.put('demo.items', 'broken', '숫자 아님');
    const payload = await slice.export();
    const data = payload.data as Record<string, { entries: [string, unknown][] }>;
    expect(data['demo.items']!.entries).toEqual([['a', 1]]);
  });

  it('뒤 slice가 틀리면 앞 slice도 복원하지 않는다', async () => {
    const { storage, slice } = await setup();
    const storage2 = createStorage(createMemoryBackend());
    const other = defineStore({ name: 'other', version: 1, schema: z.number(), defaults: () => 0 });
    await storage2.register([other]);
    const otherSlice = storeBackupSlice(storage2, {
      id: 'other',
      title: '다른 것',
      stores: [other],
    });

    await storage.single(owned).set({ ids: ['a'] });
    const backup = await collectBackup([slice, otherSlice]);
    await storage.single(owned).set({ ids: ['current'] });
    (backup.payloads.get('other')!.data as Record<string, { entries: unknown[] }>)[
      'other'
    ]!.entries = [['', '숫자 아님']];
    await expect(restoreBackup([slice, otherSlice], backup)).rejects.toBeInstanceOf(BackupError);
    expect(await storage.single(owned).get()).toEqual({ ids: ['current'] });
  });
});

describe('복원 원자성(저장소 전체)', () => {
  it('뒤 slice가 교체 중 실패하면 앞 slice까지 가져오기 전 상태로 되돌린다', async () => {
    const { storage, slice } = await setup();
    await storage.single(owned).set({ ids: ['before'] });
    await storage.keyed(items).put('k', 1);
    const backup = await collectBackup([slice]);
    (backup.payloads.get('demo')!.data as Record<string, { entries: [string, unknown][] }>)[
      'demo'
    ]!.entries = [['', { ids: ['from-backup'] }]];

    // validate는 통과하지만 import(교체)에서 실패하는 slice(용량 초과 등을 흉내 냄)
    const failing: BackupSlice = {
      id: 'late',
      title: '늦게 실패',
      version: 1,
      export: async () => ({ version: 1, data: null }),
      import: async () => {
        throw new Error('QuotaExceededError');
      },
    };
    backup.manifest.slices.push({ id: 'late', title: '늦게 실패', version: 1, mediaCount: 0 });
    backup.payloads.set('late', { version: 1, data: null });

    await expect(restoreBackup([slice, failing], backup, { storage })).rejects.toThrow(
      '되돌렸습니다',
    );
    expect(await storage.single(owned).get()).toEqual({ ids: ['before'] });
    expect(await storage.keyed(items).get('k')).toBe(1);

    // storage를 주지 않으면 앞 slice는 바뀐 채 남는다(기존 동작)
    await expect(restoreBackup([slice, failing], backup)).rejects.toThrow('QuotaExceeded');
    expect(await storage.single(owned).get()).toEqual({ ids: ['from-backup'] });
  });
});
