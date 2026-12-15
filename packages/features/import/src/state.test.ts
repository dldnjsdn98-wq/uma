import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ImageIo from './image-io.ts';

vi.mock('./image-io.ts', async (orig) => ({
  ...(await orig<typeof ImageIo>()),
  decodeImage: async (b: Blob) => {
    if ((await b.text()) === 'bad') throw new Error('decode');
    return { width: 10, height: 10, close: () => undefined } as unknown as ImageBitmap;
  },
}));

const { addFromMedia, photos, removePhoto, resetAll, setMediaReleaser } =
  await import('./state.ts');

function fakeMedia(files: Record<string, string>) {
  const log: string[] = [];
  return {
    log,
    retain: async (id: string, owner: string) => {
      if (!(id in files)) throw new Error('no media');
      log.push(`retain ${id} ${owner.split(':')[0]}`);
    },
    get: async (id: string) => (id in files ? new Blob([files[id]!]) : undefined),
    release: async (id: string, owner: string) => {
      log.push(`release ${id} ${owner.split(':')[0]}`);
      return true;
    },
  };
}

describe('보관함 사진(media) 연결', () => {
  let media: ReturnType<typeof fakeMedia>;
  beforeEach(() => {
    resetAll();
    media = fakeMedia({ m1: 'ok', m2: 'ok', m3: 'bad' });
    setMediaReleaser(media.release);
    media.log.length = 0;
  });

  it('retain 후 읽고, 사진을 빼면 release한다', async () => {
    await addFromMedia(['m1', 'm2', 'missing'], media);
    expect(photos.value.map((p) => p.media?.id)).toEqual(['m1', 'm2']);
    expect(media.log).toEqual(['retain m1 imports', 'retain m2 imports']);
    const owner = photos.value[0]!.media!.owner;
    expect(owner).toMatch(/^imports:/);
    removePhoto(photos.value[0]!.id);
    await Promise.resolve();
    expect(media.log.at(-1)).toBe('release m1 imports');
    expect(photos.value).toHaveLength(1);
  });

  it('같은 사진은 한 번만, 읽지 못하면 바로 release', async () => {
    await addFromMedia(['m1'], media);
    await addFromMedia(['m1', 'm3'], media);
    expect(photos.value).toHaveLength(1);
    expect(media.log).toEqual(['retain m1 imports', 'retain m3 imports', 'release m3 imports']);
  });

  it('화면을 비우면 모두 release', async () => {
    await addFromMedia(['m1', 'm2'], media);
    resetAll();
    await Promise.resolve();
    expect(media.log.filter((l) => l.startsWith('release'))).toEqual([
      'release m1 imports',
      'release m2 imports',
    ]);
  });
});

describe('대조 대상 바꾸기', () => {
  it('종류를 바꾸면 모든 사진을 다시 대조할 수 있다(stalePhotos 다시 계산)', async () => {
    const { setKind, stalePhotos } = await import('./state.ts');
    resetAll();
    const media = fakeMedia({ m1: 'ok' });
    setMediaReleaser(media.release);
    await addFromMedia(['m1'], media);
    // 대조를 마친 상태로 만든다
    photos.value = photos.value.map((p) => ({ ...p, matchedCrop: { ...p.crop } }));
    expect(stalePhotos.value).toHaveLength(0);
    setKind('supports');
    expect(stalePhotos.value).toHaveLength(1);
    setKind('cards');
    resetAll();
  });
});
