import { describe, expect, it, vi } from 'vitest';
import {
  createMediaStore,
  createMemoryBackend,
  createStorage,
  thumbDimensions,
  type ImageCodec,
} from '@uma/storage';
import type { ScreensDeps } from './actions.ts';
import { folderFileKey, importFolderFiles, startAutoImport } from './folder-import.ts';
import { folderImportStore, screensStore, SEEN_MAX } from './store.ts';

const codec: ImageCodec = {
  async analyze(blob, spec) {
    const m = /^img:(\d+)x(\d+)/.exec(await blob.text());
    if (!m) throw new Error('not an image');
    const t = thumbDimensions(Number(m[1]), Number(m[2]), spec);
    return {
      width: Number(m[1]),
      height: Number(m[2]),
      thumb: new Blob([`t:${t.width}x${t.height}`], { type: 'image/webp' }),
    };
  },
};

const shot = (name: string, lastModified = 1000) =>
  new File([`img:1920x1080:${name}`], name, { type: 'image/png', lastModified });

async function setup() {
  const storage = createStorage(createMemoryBackend());
  await storage.register([screensStore, folderImportStore]);
  const deps: ScreensDeps = {
    items: storage.keyed(screensStore),
    media: createMediaStore(storage, { codec }),
  };
  return { storage, deps, settings: storage.single(folderImportStore) };
}

/** 플랫폼 folderWatch 흉내 */
function fakeWatch() {
  let cb: ((files: File[]) => void) | null = null;
  const stop = vi.fn(() => (cb = null));
  return {
    watch: {
      start: vi.fn((fn: (files: File[]) => void) => {
        cb = fn;
        return stop;
      }),
    },
    stop,
    emit: (files: File[]) => cb?.(files),
    get running() {
      return cb !== null;
    },
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('저장 실패', () => {
  it('저장 공간이 모자라 받은 표시까지 못 남겨도 결과를 알린다', async () => {
    const { deps, settings } = await setup();
    const full = new DOMException('가득 참', 'QuotaExceededError');
    vi.spyOn(deps.media, 'put').mockRejectedValue(full);
    vi.spyOn(settings, 'update').mockRejectedValue(full);
    const r = await importFolderFiles(deps, settings, [shot('a.png')]);
    expect(r).toMatchObject({ added: [], failed: 1 });
  });

  it('저장하지 못한 파일은 감시가 다시 알리면 넣고, 넣은 파일은 다시 넣지 않는다(D465)', async () => {
    const { deps, settings } = await setup();
    const full = new DOMException('가득 참', 'QuotaExceededError');
    const put = vi.spyOn(deps.items, 'put').mockRejectedValueOnce(full);
    const files = [shot('a.png'), shot('b.png')];
    const r1 = await importFolderFiles(deps, settings, files);
    expect(r1).toMatchObject({ failed: 1, duplicate: 0 });
    expect(r1.added.map((e) => e.value.name)).toEqual(['b.png']);
    put.mockRestore();
    const r2 = await importFolderFiles(deps, settings, files);
    expect(r2).toMatchObject({ failed: 0, duplicate: 1 });
    expect(r2.added.map((e) => e.value.name)).toEqual(['a.png']);
    expect(await deps.items.list()).toHaveLength(2);
  });

  it('이미지로 읽지 못한 파일은 다시 알려도 또 시도하지 않는다', async () => {
    const { deps, settings } = await setup();
    const broken = new File(['깨짐'], 'x.png', { type: 'image/png', lastModified: 1000 });
    expect(await importFolderFiles(deps, settings, [broken])).toMatchObject({ rejected: 1 });
    expect(await importFolderFiles(deps, settings, [broken])).toMatchObject({
      rejected: 0,
      duplicate: 1,
    });
  });

  it('받은 표시를 못 남겨도 넣은 결과를 알린다', async () => {
    const { deps, settings } = await setup();
    vi.spyOn(settings, 'update').mockRejectedValue(new Error('실패'));
    const r = await importFolderFiles(deps, settings, [shot('a.png')]);
    expect(r.added).toHaveLength(1);
  });
});

describe('폴더 파일 표시', () => {
  it('이름·크기·수정 시각이 같으면 같은 표시', () => {
    expect(folderFileKey(shot('a.png', 1))).toBe(folderFileKey(shot('a.png', 1)));
    expect(folderFileKey(shot('a.png', 1))).not.toBe(folderFileKey(shot('a.png', 2)));
    expect(folderFileKey(shot('a.png', 1))).not.toBe(folderFileKey(shot('b.png', 1)));
    expect(folderFileKey({ name: 'a.png', size: 1, lastModified: 1 })).not.toBe(
      folderFileKey({ name: 'a.png', size: 2, lastModified: 1 }),
    );
  });
});

describe('폴더 가져오기', () => {
  it("source 'folder'로 넣고, 같은 파일은 다시 넣지 않는다", async () => {
    const { deps, settings } = await setup();
    const r1 = await importFolderFiles(deps, settings, [shot('a.png'), shot('b.png')]);
    expect(r1.added).toHaveLength(2);
    expect(r1.added.every((e) => e.value.source === 'folder')).toBe(true);
    const r2 = await importFolderFiles(deps, settings, [shot('a.png'), shot('c.png')]);
    expect(r2.added.map((e) => e.value.name)).toEqual(['c.png']);
    expect(r2.duplicate).toBe(1);
    // 한 묶음 안의 중복도 한 번만
    const r3 = await importFolderFiles(deps, settings, [shot('d.png'), shot('d.png')]);
    expect(r3.added).toHaveLength(1);
    expect(r3.duplicate).toBe(1);
    expect(await deps.items.list()).toHaveLength(4);
  });

  it('보관함에서 지운 뒤에도 같은 파일은 다시 들어오지 않는다', async () => {
    const { deps, settings } = await setup();
    const r = await importFolderFiles(deps, settings, [shot('a.png')]);
    await deps.items.delete(r.added[0]!.id);
    expect((await importFolderFiles(deps, settings, [shot('a.png')])).added).toHaveLength(0);
  });

  it(`표시는 최근 ${SEEN_MAX}개만 기억한다`, async () => {
    const { deps, settings } = await setup();
    await settings.set({
      enabled: true,
      seen: Array.from({ length: SEEN_MAX }, (_, i) => `k${i}`),
    });
    await importFolderFiles(deps, settings, [shot('a.png')]);
    const { seen } = await settings.get();
    expect(seen).toHaveLength(SEEN_MAX);
    expect(seen[0]).toBe('k1');
    expect(seen.at(-1)).toBe(folderFileKey(shot('a.png')));
  });
});

describe('자동 가져오기 켬/끔', () => {
  it('기본은 꺼져 있어 감시하지 않는다', async () => {
    const { deps, settings } = await setup();
    const w = fakeWatch();
    const dispose = startAutoImport({ watch: w.watch, settings, deps: () => deps });
    await flush();
    expect(w.watch.start).not.toHaveBeenCalled();
    dispose();
  });

  it('켜면 감시해 넣고, 끄면 멈춘다', async () => {
    const { deps, settings } = await setup();
    const w = fakeWatch();
    const onResult = vi.fn();
    const dispose = startAutoImport({ watch: w.watch, settings, deps: () => deps, onResult });
    await settings.update((s) => ({ ...s, enabled: true }));
    await vi.waitFor(() => expect(w.running).toBe(true));
    w.emit([shot('a.png')]);
    await vi.waitFor(() => expect(onResult).toHaveBeenCalledTimes(1));
    expect(onResult.mock.calls[0]![0].added).toHaveLength(1);
    // 같은 파일이 또 와도 한 장
    w.emit([shot('a.png')]);
    await vi.waitFor(() => expect(onResult).toHaveBeenCalledTimes(2));
    expect(await deps.items.list()).toHaveLength(1);

    await settings.update((s) => ({ ...s, enabled: false }));
    await vi.waitFor(() => expect(w.stop).toHaveBeenCalledTimes(1));
    expect(w.watch.start).toHaveBeenCalledTimes(1); // 표시를 저장해도 다시 시작하지 않는다
    dispose();
  });

  it('겹쳐 온 묶음도 차례로 처리해 중복이 생기지 않는다', async () => {
    const { deps, settings } = await setup();
    await settings.set({ enabled: true, seen: [] });
    const w = fakeWatch();
    const onResult = vi.fn();
    const dispose = startAutoImport({ watch: w.watch, settings, deps: () => deps, onResult });
    await vi.waitFor(() => expect(w.running).toBe(true));
    w.emit([shot('a.png')]);
    w.emit([shot('a.png'), shot('b.png')]);
    await vi.waitFor(() => expect(onResult).toHaveBeenCalledTimes(2));
    expect((await deps.items.list()).map((e) => e.value.name).sort()).toEqual(['a.png', 'b.png']);
    dispose();
    expect(w.stop).toHaveBeenCalled();
  });

  it('폴더 감시가 없는 플랫폼(웹·안드로이드)에서는 아무것도 하지 않는다', async () => {
    const { deps, settings } = await setup();
    await settings.set({ enabled: true, seen: [] });
    const dispose = startAutoImport({ watch: undefined, settings, deps: () => deps });
    dispose();
  });
});
