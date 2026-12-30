/** 다른 기능이 보낸 사진 넣기(intent screens.add) */
import { beforeAll, expect, it, vi } from 'vitest';
import { getStorage, initRuntime } from '@uma/runtime';
import { createMemoryBackend, createStorage, mediaOf } from '@uma/storage';
import feature from './index.ts';
import { screensStore } from './store.ts';

const add = feature.intents!['screens.add']!;
const items = () => getStorage().keyed(screensStore);

beforeAll(async () => {
  const storage = createStorage(createMemoryBackend());
  initRuntime({ storage, platform: { kind: 'web' } as never });
  await storage.register(feature.storage ?? []);
});

it('사진과 이름을 넣고 id를 돌려준다. 넣지 못하면 오류를 내고 보관함은 그대로다', async () => {
  const put = vi
    .spyOn(mediaOf(getStorage()), 'put')
    .mockResolvedValueOnce({ id: 'm1', width: 720, height: 1148, size: 3 } as never);
  const { id } = await add({ image: new Blob(['png'], { type: 'image/png' }), name: '게임 화면' });
  expect(await items().get(id)).toMatchObject({
    mediaId: 'm1',
    name: '게임 화면',
    source: 'capture',
    width: 720,
    height: 1148,
  });
  put.mockRejectedValueOnce(new Error('가득 참'));
  await expect(add({ image: new Blob(['png'], { type: 'image/png' }) })).rejects.toThrow();
  await expect(add({ image: new Blob(['x'], { type: 'text/plain' }) })).rejects.toThrow();
  expect(await items().list()).toHaveLength(1);
});
