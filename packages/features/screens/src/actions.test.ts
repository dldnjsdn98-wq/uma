import { describe, expect, it, vi } from 'vitest';
import {
  createMediaStore,
  createMemoryBackend,
  createStorage,
  mediaBlobStore,
  mediaInfoStore,
  mediaThumbStore,
  thumbDimensions,
  type ImageCodec,
  type StorageBackend,
} from '@uma/storage';
import {
  addScreens,
  MAX_BYTES,
  reconcileScreens,
  removeScreens,
  screensBackupSlice,
  updateScreen,
  type ScreensDeps,
} from './actions.ts';
import { screensStore } from './store.ts';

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

const png = (name: string, w = 1080, h = 2340) =>
  new File([`img:${w}x${h}:${name}`], name, { type: 'image/png' });

async function setup(backend: StorageBackend = createMemoryBackend()) {
  const storage = createStorage(backend);
  await storage.register([screensStore]);
  const media = createMediaStore(storage, { codec });
  let t = Date.parse('2026-12-10T00:00:00Z');
  const deps: ScreensDeps = {
    items: storage.keyed(screensStore),
    media,
    now: () => new Date((t += 1000)),
  };
  return { backend, storage, media, deps };
}

async function mediaResidue(backend: StorageBackend) {
  let n = 0;
  for (const def of [mediaInfoStore, mediaBlobStore, mediaThumbStore])
    n += (await backend.entries(def.name)).length;
  return n;
}

describe('screens actions', () => {
  it('해석하지 못한 파일과 저장하지 못한 파일을 나눠 센다', async () => {
    const { backend, deps } = await setup();
    const broken = new File(['깨짐'], 'x.png', { type: 'image/png' });
    expect(await addScreens(deps, [broken], 'file')).toMatchObject({ rejected: 1, failed: 0 });
    vi.spyOn(backend, 'put').mockRejectedValueOnce(new DOMException('', 'QuotaExceededError'));
    const r = await addScreens(deps, [png('a.png'), png('b.png')], 'file');
    expect(r).toMatchObject({ rejected: 0, failed: 1 });
    expect(r.added.map((e) => e.value.name)).toEqual(['b.png']);
  });

  it('저장 중에 지워도 지운 사진이 되살아나지 않는다', async () => {
    const { backend, deps } = await setup();
    const id = (await addScreens(deps, [png('a.png')], 'file')).added[0]!.id;
    await Promise.all([updateScreen(deps, id, { name: '새 이름' }), removeScreens(deps, [id])]);
    expect(await deps.items.list()).toHaveLength(0);
    expect(await mediaResidue(backend)).toBe(0);
  });

  it('겹친 수정이 서로를 덮지 않고, 하나가 실패해도 다음 수정은 된다', async () => {
    const { backend, deps } = await setup();
    const id = (await addScreens(deps, [png('a.png')], 'file')).added[0]!.id;
    await Promise.all([
      updateScreen(deps, id, { name: '새 이름' }),
      updateScreen(deps, id, { memo: '메모' }),
      updateScreen(deps, id, (v) => ({ tags: [...v.tags, '가'] })),
      updateScreen(deps, id, (v) => ({ tags: [...v.tags, '나'] })),
    ]);
    const want = { name: '새 이름', memo: '메모', tags: ['가', '나'] };
    expect(await deps.items.get(id)).toMatchObject(want);

    const put = vi.spyOn(backend, 'put');
    await updateScreen(deps, id, () => null);
    expect(put).not.toHaveBeenCalled();
    put.mockRejectedValueOnce(new Error('실패'));
    const failed = updateScreen(deps, id, { name: '안 됨' });
    const next = updateScreen(deps, id, { memo: '다음' });
    await expect(failed).rejects.toThrow('실패');
    await next;
    expect(await deps.items.get(id)).toMatchObject({ ...want, memo: '다음' });
  });

  it('이미지만 보관하고 레코드를 하나씩 만든다', async () => {
    const { deps, media } = await setup();
    const r = await addScreens(
      deps,
      [png('a.png'), new File(['x'], 'b.txt', { type: 'text/plain' }), png('image.png')],
      'file',
    );
    expect(r.added).toHaveLength(2);
    expect(r.rejected).toBe(1);
    expect(r.added[0]!.value).toMatchObject({ name: 'a.png', width: 1080, height: 2340 });
    expect(r.added[1]!.value.name).toBe(''); // 붙여넣기 기본 이름은 비운다
    expect(await deps.items.list()).toHaveLength(2);
    expect(await media.list()).toHaveLength(2);
  });

  it('이미지 형식이지만 읽지 못하면 남기지 않는다', async () => {
    const { deps, backend } = await setup();
    const r = await addScreens(
      deps,
      [new File(['broken'], 'x.png', { type: 'image/png' })],
      'drop',
    );
    expect(r).toMatchObject({ added: [], rejected: 1 });
    expect(await mediaResidue(backend)).toBe(0);
  });

  it('너무 큰 파일은 받지 않는다', async () => {
    const { deps } = await setup();
    const big = { type: 'image/png', size: MAX_BYTES + 1 } as Blob;
    const r = await addScreens(deps, [big], 'file');
    expect(r.tooLarge).toBe(1);
  });

  it('완료 기준 1: 삭제 후 media 잔존 0', async () => {
    const { deps, backend } = await setup();
    const { added } = await addScreens(deps, [png('1.png'), png('2.png'), png('3.png')], 'file');
    expect(await mediaResidue(backend)).toBe(9);
    expect(
      await removeScreens(
        deps,
        added.map((e) => e.id),
      ),
    ).toBe(3);
    expect(await deps.items.list()).toEqual([]);
    expect(await mediaResidue(backend)).toBe(0);
  });

  it('다른 기능이 retain한 사진은 보관함에서 지워도 남고, 그쪽이 놓으면 사라진다', async () => {
    const { deps, media, backend } = await setup();
    const { added } = await addScreens(deps, [png('1.png')], 'file');
    const mediaId = added[0]!.value.mediaId;
    await media.retain(mediaId, 'receipts:w1');
    await removeScreens(deps, [added[0]!.id]);
    expect(await media.get(mediaId)).toBeDefined();
    await media.release(mediaId, 'receipts:w1');
    expect(await mediaResidue(backend)).toBe(0);
  });

  it('이름·태그·메모를 고친다', async () => {
    const { deps } = await setup();
    const { added } = await addScreens(deps, [png('1.png')], 'paste');
    const next = await updateScreen(deps, added[0]!.id, { tags: ['인자'], memo: '3성' });
    expect(next).toMatchObject({ tags: ['인자'], memo: '3성', name: '1.png' });
    expect(await updateScreen(deps, 'nope', { memo: '' })).toBeNull();
  });

  it('레코드 없는 보관함 참조를 정리한다', async () => {
    const { deps, media, backend } = await setup();
    await media.put(png('x.png'), { owner: 'screens:ghost' });
    expect(await reconcileScreens(deps)).toBe(1);
    expect(await mediaResidue(backend)).toBe(0);
  });

  it.each([
    // 사진만 있고 레코드는 없는 틈에 정리가 통째로 들어간다
    { slow: '레코드 쓰기', record: 6, list: 1 },
    // 정리가 두 목록을 읽는 사이에 사진 한 장이 통째로 들어온다
    { slow: '목록 읽기', record: 1, list: 8 },
  ])('시작 정리와 겹쳐 더해도 사진이 지워지지 않는다(D297, $slow 느림)', async (speed) => {
    // setTimeout은 한 번에 1ms 넘게 걸려 느리다
    const turn = () =>
      new Promise<void>((done) => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => {
          port1.close();
          done();
        };
        port2.postMessage(null);
      });
    const wait = async (n: number) => {
      for (let i = 0; i < n; i++) await turn();
    };
    /** 저장소 호출마다 한 박자 쉬게 해 두 작업이 어디서든 갈마들게 한다 */
    const slowBackend = (): StorageBackend => {
      const b = createMemoryBackend();
      const slow =
        <A extends unknown[], R>(fn: (...a: A) => Promise<R>) =>
        async (...a: A) => {
          await turn();
          return fn(...a);
        };
      return {
        ...b,
        get: slow(b.get),
        put: async (store, key, value) => {
          await wait(store === screensStore.name ? speed.record : 1);
          return b.put(store, key, value);
        },
        delete: slow(b.delete),
        entries: async (store) => {
          await wait(speed.list);
          return b.entries(store);
        },
      };
    };
    const lost: string[] = [];
    const check = async (label: string, deps: ScreensDeps, count: number) => {
      const items = await deps.items.list();
      expect(items).toHaveLength(count);
      for (const { value } of items) if (!(await deps.media.get(value.mediaId))) lost.push(label);
    };
    // 더하기와 정리 중 어느 쪽이 얼마나 먼저 시작해도 같아야 한다
    for (let lead = -24; lead <= 24; lead++) {
      const { deps, media } = await setup(slowBackend());
      await addScreens(deps, [png('old.png')], 'file');
      const ghost = await media.put(png('ghost.png'), { owner: 'screens:ghost' });
      const adding = wait(Math.max(0, lead)).then(() =>
        addScreens(deps, [png('a.png'), png('b.png')], 'paste'),
      );
      await wait(Math.max(0, -lead));
      await Promise.all([adding, reconcileScreens(deps)]);
      await check(`더하기 ${lead}`, deps, 3);
      expect(await media.get(ghost.id)).toBeUndefined(); // 진짜 고아는 정리된다

      // 백업 복원도 사진 → 레코드 순서로 쓴다
      const slice = screensBackupSlice(() => deps);
      const payload = await slice.export();
      const b = await setup(slowBackend());
      const restoring = wait(Math.max(0, lead)).then(() =>
        screensBackupSlice(() => b.deps).import(payload),
      );
      await wait(Math.max(0, -lead));
      await Promise.all([restoring, reconcileScreens(b.deps)]);
      await check(`복원 ${lead}`, b.deps, 3);
    }
    expect(lost).toEqual([]);
  });

  it('백업을 내보내고 다시 들여오면 같고, 고아가 없다', async () => {
    const a = await setup();
    const { added } = await addScreens(a.deps, [png('1.png'), png('2.png')], 'file');
    await updateScreen(a.deps, added[0]!.id, { tags: ['영수증'] });
    const slice = screensBackupSlice(() => a.deps);
    const payload = await slice.export();
    expect(payload.media).toHaveLength(2);
    expect(payload.media![0]!.path).toMatch(/\.png$/);

    // 다른 저장소(다른 사진이 이미 있음)에 복원
    const b = await setup();
    const { added: old } = await addScreens(b.deps, [png('old.png')], 'file');
    const keep = await b.media.put(png('factor.png'), { owner: 'factors:i1' });
    const sliceB = screensBackupSlice(() => b.deps);
    await sliceB.validate!(payload);
    await sliceB.import(payload);

    const items = await b.deps.items.list();
    expect(items.map((e) => e.id).sort()).toEqual(added.map((e) => e.id).sort());
    expect(items.find((e) => e.id === added[0]!.id)!.value.tags).toEqual(['영수증']);
    expect(await b.media.get(old[0]!.value.mediaId)).toBeUndefined(); // 옛 보관함 사진은 지워짐
    expect(await b.media.get(keep.id)).toBeDefined(); // 다른 기능 사진은 남음
    expect((await b.media.list()).length).toBe(3);

    // 다시 모두 지우면 보관함 사진은 남지 않는다
    await removeScreens(
      b.deps,
      items.map((e) => e.id),
    );
    expect((await b.media.list()).map((i) => i.id)).toEqual([keep.id]);
  });

  it('복원 중 사진 하나가 실패하면 건수를 알리고 옛 보관함은 비우지 않는다', async () => {
    const a = await setup();
    await addScreens(a.deps, [png('1.png'), png('2.png')], 'file');
    const payload = await screensBackupSlice(() => a.deps).export();
    // 두 번째 사진을 이미지가 아닌 파일로 바꾼다(media.put이 거부)
    payload.media![1] = {
      path: payload.media![1]!.path,
      blob: new Blob(['x'], { type: 'text/plain' }),
    };

    const b = await setup();
    const { added: old } = await addScreens(b.deps, [png('old.png')], 'file');
    const slice = screensBackupSlice(() => b.deps);
    await slice.validate!(payload);
    await expect(slice.import(payload)).rejects.toThrow('1장');
    // 새것을 먼저 넣고 옛것을 정리하므로, 실패해도 보관함이 비지 않는다
    const ids = (await b.deps.items.list()).map((e) => e.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(await b.media.get(old[0]!.value.mediaId)).toBeUndefined(); // 백업에 없는 옛 항목은 정리됨
  });

  it('형식이 틀린 백업은 검증에서 거부한다', async () => {
    const { deps } = await setup();
    const slice = screensBackupSlice(() => deps);
    await expect(slice.validate!({ version: 2, data: { items: [] } })).rejects.toThrow();
    await expect(
      slice.validate!({
        version: 1,
        data: { items: [{ id: 'a', value: { bad: 1 }, media: 'x.png' }] },
        media: [],
      }),
    ).rejects.toThrow();
    await expect(
      slice.validate!({
        version: 1,
        data: {
          items: [
            {
              id: 'a',
              value: {
                mediaId: 'm1',
                name: '',
                createdAt: '2026-12-10T00:00:00.000Z',
                tags: [],
                memo: '',
                width: 1,
                height: 1,
                size: 1,
                source: 'file',
              },
              media: 'missing.png',
            },
          ],
        },
        media: [],
      }),
    ).rejects.toThrow(/사진이 없습니다/);
  });
});
