import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { createMemoryBackend, type StorageBackend } from './backend.ts';
import { createIdbBackend } from './idb.ts';
import { thumbDimensions, type ImageCodec } from './image-codec.ts';
import { createMediaStore, MediaError } from './media.ts';
import { mediaBlobStore, mediaInfoStore, mediaThumbStore } from './media-stores.ts';
import { createStorage } from './storage.ts';

/** 테스트용 해석기: 'img:<w>x<h>' 글자를 이미지로 본다. */
export const fakeCodec: ImageCodec = {
  async analyze(blob, spec) {
    const text = await blob.text();
    const m = /^img:(\d+)x(\d+)/.exec(text);
    if (!m) throw new Error('not an image');
    const t = thumbDimensions(Number(m[1]), Number(m[2]), spec);
    return {
      width: Number(m[1]),
      height: Number(m[2]),
      thumb: new Blob([`thumb:${t.width}x${t.height}`], { type: 'image/webp' }),
    };
  },
};

const img = (w = 1080, h = 2340, extra = '') =>
  new Blob([`img:${w}x${h}${extra}`], { type: 'image/png' });

const backends: [string, () => Promise<StorageBackend>][] = [
  ['memory', async () => createMemoryBackend()],
  ['indexeddb', async () => createIdbBackend(`media-${Math.random()}`)],
];

async function residue(backend: StorageBackend) {
  let n = 0;
  for (const def of [mediaInfoStore, mediaBlobStore, mediaThumbStore])
    n += (await backend.entries(def.name)).length;
  return n;
}

describe('thumbDimensions', () => {
  it('짧은 변을 맞추고 확대하지 않는다', () => {
    expect(thumbDimensions(1080, 2340)).toEqual({ width: 256, height: 555 });
    expect(thumbDimensions(1920, 1080)).toEqual({ width: 455, height: 256 });
    expect(thumbDimensions(100, 50)).toEqual({ width: 100, height: 50 });
  });
  it('긴 변 상한을 지킨다', () => {
    expect(thumbDimensions(1000, 16000)).toEqual({ width: 64, height: 1024 });
  });
});

describe.each(backends)('media (%s)', (_, make) => {
  const setup = async () => {
    const backend = await make();
    const storage = createStorage(backend);
    const media = createMediaStore(storage, {
      codec: fakeCodec,
      now: () => new Date('2026-12-10T00:00:00Z'),
    });
    return { backend, storage, media };
  };

  it.each([mediaBlobStore, mediaThumbStore, mediaInfoStore])(
    '넣는 도중($name 쓰기 직전) 저장소를 되돌려도 원본 없는 정보가 남지 않는다(D458)',
    async (store) => {
      const { backend, storage, media } = await setup();
      const old = await media.put(img(10, 10), { owner: 'screens:old' });
      const snapshot = await storage.snapshot();
      const put = backend.put.bind(backend);
      let rolledBack = false;
      backend.put = async (name, key, value) => {
        if (name === store.name && !rolledBack) {
          rolledBack = true;
          await storage.restoreSnapshot(snapshot);
        }
        await put(name, key, value);
      };
      const info = await media.put(img(), { owner: 'folder:a' });
      expect(rolledBack).toBe(true);
      expect((await media.list()).map((i) => i.id).sort()).toEqual([old.id, info.id].sort());
      expect(await (await media.get(info.id))?.text()).toBe('img:1080x2340');
      expect(await media.thumb(info.id)).toBeTruthy();
    },
  );

  it('넣고 원본·썸네일·정보를 읽는다', async () => {
    const { media } = await setup();
    const info = await media.put(img(), { owner: 'screens:a' });
    expect(info).toMatchObject({
      type: 'image/png',
      width: 1080,
      height: 2340,
      owners: ['screens:a'],
      createdAt: '2026-12-10T00:00:00.000Z',
    });
    expect(await (await media.get(info.id))!.text()).toBe('img:1080x2340');
    expect(await (await media.thumb(info.id))!.text()).toBe('thumb:256x555');
    expect((await media.list()).map((i) => i.id)).toEqual([info.id]);
  });

  it('이미지가 아니면 MediaError이고 아무것도 남지 않는다', async () => {
    const { media, backend } = await setup();
    await expect(media.put(new Blob(['hello']))).rejects.toBeInstanceOf(MediaError);
    expect(await residue(backend)).toBe(0);
  });

  it('소유자가 모두 놓으면 지운다(잔존 0)', async () => {
    const { media, backend } = await setup();
    const { id } = await media.put(img(), { owner: 'screens:a' });
    await media.retain(id, 'receipts:w1');
    await media.retain(id, 'receipts:w1'); // 같은 소유자는 한 번만
    expect((await media.info(id))!.owners).toEqual(['screens:a', 'receipts:w1']);
    expect(await media.release(id, 'screens:a')).toBe(false);
    expect(await media.get(id)).toBeDefined();
    expect(await media.release(id, 'receipts:w1')).toBe(true);
    expect(await media.get(id)).toBeUndefined();
    expect(await residue(backend)).toBe(0);
    // 없는 사진을 놓아도 문제없다
    expect(await media.release(id, 'receipts:w1')).toBe(false);
  });

  it('없는 사진은 retain할 수 없다', async () => {
    const { media } = await setup();
    await expect(media.retain('m_none', 'x:1')).rejects.toBeInstanceOf(MediaError);
  });

  it('동시에 retain·release해도 참조를 잃지 않는다', async () => {
    const { media } = await setup();
    const { id } = await media.put(img(), { owner: 'a:0' });
    await Promise.all(Array.from({ length: 20 }, (_, i) => media.retain(id, `b:${i}`)));
    expect((await media.info(id))!.owners).toHaveLength(21);
    await Promise.all(Array.from({ length: 20 }, (_, i) => media.release(id, `b:${i}`)));
    expect((await media.info(id))!.owners).toEqual(['a:0']);
  });

  it('releaseOwners는 접두어가 같은 소유자만 놓는다', async () => {
    const { media, backend } = await setup();
    const a = await media.put(img(1, 1), { owner: 'screens:1' });
    const b = await media.put(img(2, 2), { owner: 'screens:2' });
    await media.retain(b.id, 'factors:x');
    expect(await media.releaseOwners('screens:')).toBe(1);
    expect(await media.info(a.id)).toBeUndefined();
    expect((await media.info(b.id))!.owners).toEqual(['factors:x']);
    await media.release(b.id, 'factors:x');
    expect(await residue(backend)).toBe(0);
  });

  it('id를 정해 넣으면(복원) 있는 사진에는 소유자만 더한다', async () => {
    const { media } = await setup();
    const first = await media.put(img(), { id: 'm_fixed', owner: 'screens:1' });
    expect(first.id).toBe('m_fixed');
    const again = await media.put(img(9, 9), { id: 'm_fixed', owner: 'receipts:1' });
    expect(again.width).toBe(1080);
    expect((await media.info('m_fixed'))!.owners).toEqual(['screens:1', 'receipts:1']);
    await expect(media.put(img(), { id: '../bad' })).rejects.toBeInstanceOf(MediaError);
  });

  it('gc는 소유자 없는 사진과 정보 없는 Blob을 치운다', async () => {
    const { media, backend } = await setup();
    await media.put(img()); // 소유자 없음
    const kept = await media.put(img(), { owner: 'screens:1' });
    await backend.put(mediaBlobStore.name, 'm_orphan', new Blob(['x']));
    await backend.put(mediaThumbStore.name, 'm_orphan', new Blob(['x']));
    expect(await media.gc()).toBe(3); // 소유자 없는 사진 1 + 고아 Blob 2
    expect((await media.list()).map((i) => i.id)).toEqual([kept.id]);
    expect(await residue(backend)).toBe(3);
  });

  it('바뀌면 알린다', async () => {
    const { media } = await setup();
    let n = 0;
    await media.list(); // 등록
    const off = media.subscribe(() => n++);
    const { id } = await media.put(img(), { owner: 'x:1' });
    await media.release(id, 'x:1');
    off();
    expect(n).toBeGreaterThan(0);
  });
});
