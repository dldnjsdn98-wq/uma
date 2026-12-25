import { strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { BackupPayload, BackupSlice } from '@uma/schema';
import { createMemoryBackend } from './backend.ts';
import { BACKUP_FORMAT, BackupError, storeBackupSlice } from './backup.ts';
import {
  backupFileName,
  exportBackup,
  importBackup,
  isSafeMediaPath,
  unpackBackup,
} from './backup-zip.ts';
import { defineStore } from './define.ts';
import { createStorage } from './storage.ts';

const ownership = defineStore({
  name: 'collection',
  version: 1,
  schema: z.object({
    ownedCards: z.array(z.string()),
    ownedSupports: z.array(
      z.object({ id: z.string(), limitBreak: z.union([z.number().int().min(0).max(4), z.null()]) }),
    ),
  }),
  defaults: () => ({ ownedCards: [], ownedSupports: [] }),
});
const notes = defineStore({ kind: 'keyed', name: 'notes', version: 1, schema: z.string() });

/** media가 있는 slice(메모리 안에서): 스크린샷 보관함 같은 기능을 흉내 낸다. */
function mediaSlice() {
  let items: { id: string; bytes: Uint8Array }[] = [];
  const slice: BackupSlice = {
    id: 'screens',
    title: '보관함',
    version: 1,
    async export() {
      return {
        version: 1,
        data: items.map((i) => ({ id: i.id })),
        media: items.map((i) => ({ path: `${i.id}.webp`, blob: new Blob([i.bytes as BlobPart]) })),
      };
    },
    async import(payload: BackupPayload) {
      const list = payload.data as { id: string }[];
      items = await Promise.all(
        list.map(async ({ id }) => {
          const m = payload.media!.find((x) => x.path === `${id}.webp`)!;
          return { id, bytes: new Uint8Array(await m.blob.arrayBuffer()) };
        }),
      );
    },
  };
  return {
    slice,
    get: () => items,
    set: (v: typeof items) => (items = v),
  };
}

async function setup() {
  const storage = createStorage(createMemoryBackend());
  await storage.register([ownership, notes]);
  const collection = storeBackupSlice(storage, {
    id: 'collection',
    title: '보유 목록',
    stores: [ownership],
  });
  const notesSlice = storeBackupSlice(storage, { id: 'notes', title: '메모', stores: [notes] });
  const media = mediaSlice();
  return { storage, slices: [collection, notesSlice, media.slice], media };
}

describe('백업 ZIP', () => {
  it('내보내기 → 초기화 → 가져오기 왕복하면 데이터가 같다(사진 포함)', async () => {
    const { storage, slices, media } = await setup();
    const owned = {
      ownedCards: ['100101', '100201'],
      ownedSupports: [
        { id: '30001', limitBreak: 4 as const },
        { id: '30002', limitBreak: null },
        { id: '30003', limitBreak: 0 as const },
      ],
    };
    await storage.single(ownership).set(owned);
    await storage.keyed(notes).put('a', '첫 메모');
    await storage.keyed(notes).put('b', '두 번째 🐴');
    const pic = new Uint8Array(4096).map((_, i) => (i * 31) % 256);
    media.set([{ id: 'shot1', bytes: pic }]);

    const out = await exportBackup(slices, { now: new Date('2026-12-10T15:30:00Z') });
    expect(out.fileName).toBe('인자공방-백업-2026-12-11.zip');
    expect(out.blob.type).toBe('application/zip');
    expect(out.manifest.slices.map((s) => [s.id, s.mediaCount])).toEqual([
      ['collection', 0],
      ['notes', 0],
      ['screens', 1],
    ]);

    // 초기화
    await storage.single(ownership).reset();
    await storage.keyed(notes).clear();
    media.set([]);

    const report = await importBackup(slices, out.blob);
    expect(report).toEqual({ restored: ['collection', 'notes', 'screens'], unknown: [] });
    expect(await storage.single(ownership).get()).toEqual(owned);
    expect(await storage.keyed(notes).list()).toEqual([
      { id: 'a', value: '첫 메모' },
      { id: 'b', value: '두 번째 🐴' },
    ]);
    expect(media.get()).toEqual([{ id: 'shot1', bytes: pic }]);
  });

  it('같은 파일을 두 번 가져와도 된다', async () => {
    const { storage, slices } = await setup();
    await storage.single(ownership).set({ ownedCards: ['1'], ownedSupports: [] });
    const { blob } = await exportBackup(slices);
    await storage.single(ownership).reset();
    await importBackup(slices, blob);
    await storage.single(ownership).set({ ownedCards: ['changed'], ownedSupports: [] });
    await importBackup(slices, blob);
    expect((await storage.single(ownership).get()).ownedCards).toEqual(['1']);
  });

  it('부분 내보내기·가져오기', async () => {
    const { storage, slices } = await setup();
    await storage.single(ownership).set({ ownedCards: ['1'], ownedSupports: [] });
    await storage.keyed(notes).put('a', '메모');
    const part = await exportBackup(slices, {
      only: ['collection'],
      now: new Date('2026-12-10T00:00:00Z'),
    });
    expect(part.fileName).toBe('인자공방-백업-보유목록-2026-12-10.zip');
    expect(part.manifest.slices.map((s) => s.id)).toEqual(['collection']);

    // 전체 백업에서 메모만 가져오면 보유 목록은 그대로
    const full = await exportBackup(slices);
    await storage.single(ownership).set({ ownedCards: ['keep'], ownedSupports: [] });
    await storage.keyed(notes).clear();
    const r = await importBackup(slices, full.blob, { only: ['notes'] });
    expect(r.restored).toEqual(['notes']);
    expect((await storage.single(ownership).get()).ownedCards).toEqual(['keep']);
    expect(await storage.keyed(notes).get('a')).toBe('메모');
  });

  it('이 앱에 없는 영역은 unknown으로 알려 주고 나머지는 가져온다', async () => {
    const { storage, slices } = await setup();
    await storage.single(ownership).set({ ownedCards: ['1'], ownedSupports: [] });
    const { blob } = await exportBackup(slices);
    await storage.single(ownership).reset();
    const r = await importBackup([slices[0]!], blob);
    expect(r).toEqual({ restored: ['collection'], unknown: ['notes', 'screens'] });
    expect((await storage.single(ownership).get()).ownedCards).toEqual(['1']);
  });

  it('형식이 틀린 데이터가 하나라도 있으면 아무것도 바꾸지 않는다', async () => {
    const { storage, slices } = await setup();
    const manifest = {
      format: BACKUP_FORMAT,
      formatVersion: 1,
      createdAt: '2026-12-10T00:00:00.000Z',
      createdDateKst: '2026-12-10',
      slices: [
        { id: 'notes', title: '메모', version: 1, mediaCount: 0 },
        { id: 'collection', title: '보유 목록', version: 1, mediaCount: 0 },
      ],
    };
    const zip = zipSync({
      'manifest.json': strToU8(JSON.stringify(manifest)),
      'data/notes.json': strToU8(
        JSON.stringify({
          version: 1,
          data: { notes: { version: 1, entries: [['x', '새 메모']] } },
        }),
      ),
      'data/collection.json': strToU8(
        JSON.stringify({
          version: 1,
          data: { collection: { version: 1, entries: [['', { ownedCards: 'not-array' }]] } },
        }),
      ),
    });
    await storage.keyed(notes).put('a', '원래');
    await expect(importBackup(slices, new Blob([zip as BlobPart]))).rejects.toBeInstanceOf(
      BackupError,
    );
    expect(await storage.keyed(notes).list()).toEqual([{ id: 'a', value: '원래' }]);
  });

  it('ZIP이 아니거나 다른 앱 파일이면 거부', async () => {
    await expect(unpackBackup(new Blob(['hello']))).rejects.toThrow('ZIP 파일을 열 수 없습니다');
    const other = zipSync({ 'readme.txt': strToU8('x') });
    await expect(unpackBackup(new Blob([other as BlobPart]))).rejects.toThrow(
      '인자 공방 백업 파일이 아닙니다',
    );
    const wrongFormat = zipSync({
      'manifest.json': strToU8(JSON.stringify({ kind: 'inja-workshop-profile', version: 1 })),
    });
    await expect(unpackBackup(new Blob([wrongFormat as BlobPart]))).rejects.toThrow(
      '인자 공방 백업 파일이 아닙니다',
    );
  });

  it('__proto__ 키·위험한 경로·빠진 사진을 거부', async () => {
    const manifest = (slices: unknown[]) =>
      strToU8(
        JSON.stringify({
          format: BACKUP_FORMAT,
          formatVersion: 1,
          createdAt: 'x',
          createdDateKst: '2026-12-10',
          slices,
        }),
      );
    const s = [{ id: 'screens', title: '보관함', version: 1, mediaCount: 1 }];
    const proto = zipSync({
      'manifest.json': manifest(s),
      'data/screens.json': strToU8('{"version":1,"data":{"__proto__":{"x":1}}}'),
    });
    await expect(unpackBackup(new Blob([proto as BlobPart]))).rejects.toThrow('읽을 수 없습니다');

    const traversal = zipSync({
      'manifest.json': manifest(s),
      'data/screens.json': strToU8(
        JSON.stringify({ version: 1, data: [], media: ['../../evil.webp'] }),
      ),
    });
    await expect(unpackBackup(new Blob([traversal as BlobPart]))).rejects.toThrow('손상');

    const missing = zipSync({
      'manifest.json': manifest(s),
      'data/screens.json': strToU8(JSON.stringify({ version: 1, data: [], media: ['a.webp'] })),
    });
    await expect(unpackBackup(new Blob([missing as BlobPart]))).rejects.toThrow('사진이 빠졌');

    const badId = zipSync({
      'manifest.json': manifest([{ id: '../x', title: 't', version: 1, mediaCount: 0 }]),
    });
    await expect(unpackBackup(new Blob([badId as BlobPart]))).rejects.toThrow('손상');
  });

  it('media 경로 검사', () => {
    expect(isSafeMediaPath('a.webp')).toBe(true);
    expect(isSafeMediaPath('2026/12/a-1_b.png')).toBe(true);
    for (const bad of ['', '../a', 'a/../b', '/abs', 'a\\b', './a', 'a//b', '한글.png'])
      expect(isSafeMediaPath(bad)).toBe(false);
  });

  it('파일 이름', () => {
    const slices = [
      { id: 'a', title: '보유 목록', version: 1, mediaCount: 0 },
      { id: 'b', title: '설정', version: 1, mediaCount: 0 },
    ];
    expect(backupFileName({ createdDateKst: '2026-12-10', slices })).toBe(
      '인자공방-백업-2026-12-10.zip',
    );
    expect(backupFileName({ createdDateKst: '2026-12-10', slices }, { partial: true })).toBe(
      '인자공방-백업-부분-2026-12-10.zip',
    );
    expect(
      backupFileName({ createdDateKst: '2026-12-10', slices }, { prefix: '인자공방-자동백업' }),
    ).toBe('인자공방-자동백업-2026-12-10.zip');
  });
});

/** 중앙 디렉터리에 적힌 "풀었을 때 크기"만 바꾼다(실제 내용은 그대로) */
function forgeSize(zip: Uint8Array, name: string, size: number): Uint8Array {
  const out = zip.slice();
  const view = new DataView(out.buffer);
  for (let i = 0; i < out.length - 46; i++) {
    if (view.getUint32(i, true) !== 0x02014b50) continue;
    const len = view.getUint16(i + 28, true);
    if (new TextDecoder().decode(out.subarray(i + 46, i + 46 + len)) !== name) continue;
    view.setUint32(i + 24, size, true);
    return out;
  }
  throw new Error('항목 없음');
}

describe('가져오기 한도', () => {
  const manifest = strToU8(
    JSON.stringify({
      format: BACKUP_FORMAT,
      formatVersion: 1,
      createdAt: '',
      createdDateKst: '',
      slices: [{ id: 'demo', title: '데모', version: 1, mediaCount: 0 }],
    }),
  );
  const blob = (z: Uint8Array) => new Blob([z as BlobPart]);
  // 압축되지 않는 내용이라야 큰 크기를 적어도 fflate의 압축률 검사(1032배)를 지난다
  const noise = new Uint8Array(1024 ** 2);
  for (let i = 0, x = 1; i < noise.length; i++) noise[i] = (x = (x * 48271) % 2147483647) & 255;

  it.each(['manifest.json', 'data/demo.json'])(
    '너무 큰 %s은 풀기 전에 거부한다(D284)',
    async (name) => {
      const files = { 'manifest.json': manifest, 'data/demo.json': noise, [name]: noise };
      const zip = forgeSize(zipSync(files), name, 300 * 1024 ** 2);
      await expect(unpackBackup(blob(zip))).rejects.toThrow('백업 파일이 너무 큽니다');
    },
  );

  it('크기를 작게 속여도 적힌 크기보다 많이 풀지 않는다(5-B1)', async () => {
    const zip = forgeSize(
      zipSync({ 'manifest.json': manifest, 'data/demo.json': new Uint8Array(20 * 1024 ** 2) }),
      'data/demo.json',
      100,
    );
    expect(zip.length).toBeLessThan(100_000);
    await expect(unpackBackup(blob(zip))).rejects.toBeInstanceOf(BackupError);
    expect(unzipSync(zip)['data/demo.json']?.length ?? 0).toBeLessThanOrEqual(100);
  });
});
