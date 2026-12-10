import { z } from 'zod';
import { createId, createLogger } from '@uma/core';
import type { MediaId } from '@uma/schema';
import { defineStore } from './define.ts';
import type { Storage, StoreListener } from './storage.ts';

const log = createLogger('media');

/**
 * 사진(Blob) 저장소. 원본·썸네일·정보를 따로 두고, **소유자 참조**로 수명을 관리한다.
 *
 *  - `put(blob, { owner })`로 넣으면 그 소유자가 참조를 하나 갖는다.
 *  - 다른 기능이 같은 사진을 계속 쓰려면 `retain(id, owner)`로 자기 참조를 더한다.
 *  - 소유자가 다 `release`하면 원본·썸네일·정보를 모두 지운다(고아 키 없음).
 *  - 소유자는 `'<기능 id>:<항목 id>'` 형식을 쓴다. 같은 소유자의 retain은 한 번만 센다(멱등).
 *
 * 원본과 썸네일은 IndexedDB에 Blob 그대로 들어간다. 화면·사진은 기기 밖으로 나가지 않는다.
 */

/** 저장된 사진 하나의 정보. */
export interface MediaInfo {
  id: MediaId;
  /** MIME 형식(image/png 등) */
  type: string;
  /** 원본 바이트 수 */
  size: number;
  width: number;
  height: number;
  /** ISO 시각(UTC) */
  createdAt: string;
  /** 참조하는 소유자('screens:<id>' 등). 비면 지워진다. */
  owners: string[];
}

/** 이미지 해석기(브라우저 기본 구현, 테스트에서는 주입). */
export interface ImageCodec {
  /** 크기를 읽고 썸네일을 만든다. 이미지가 아니면 예외. */
  analyze(blob: Blob, thumb: ThumbSpec): Promise<{ width: number; height: number; thumb: Blob }>;
}

/** 썸네일 크기 규칙: 짧은 변을 shortSide로 줄이되 긴 변은 maxLongSide를 넘지 않는다(확대 없음). */
export interface ThumbSpec {
  shortSide: number;
  maxLongSide: number;
}

export const DEFAULT_THUMB: ThumbSpec = { shortSide: 256, maxLongSide: 1024 };

/** 썸네일 크기(순수 함수). */
export function thumbDimensions(
  width: number,
  height: number,
  spec: ThumbSpec = DEFAULT_THUMB,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 1, height: 1 };
  const scale = Math.min(
    1,
    spec.shortSide / Math.min(width, height),
    spec.maxLongSide / Math.max(width, height),
  );
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export class MediaError extends Error {
  override name = 'MediaError';
}

export interface MediaPutOptions {
  /** 처음 참조할 소유자. 없으면 소유자 없이 넣고, 다음 gc에서 지워질 수 있다. */
  owner?: string;
  /** 백업 복원용: 이 id로 넣는다. 이미 있으면 Blob은 그대로 두고 소유자만 더한다. */
  id?: MediaId;
  /** 백업 복원용: 원래 만든 시각 */
  createdAt?: string;
}

export interface MediaStore {
  /** 사진을 넣는다(크기 확인·썸네일 생성). 이미지가 아니면 MediaError. */
  put(blob: Blob, opts?: MediaPutOptions): Promise<MediaInfo>;
  /** 원본 */
  get(id: MediaId): Promise<Blob | undefined>;
  /** 썸네일(WebP 또는 PNG). 목록에는 이것만 쓴다. */
  thumb(id: MediaId): Promise<Blob | undefined>;
  info(id: MediaId): Promise<MediaInfo | undefined>;
  list(): Promise<MediaInfo[]>;
  /** 소유자 참조를 더한다(같은 소유자는 한 번만). 없는 id면 MediaError. */
  retain(id: MediaId, owner: string): Promise<void>;
  /** 소유자 참조를 뺀다. 남은 소유자가 없으면 지우고 true. */
  release(id: MediaId, owner: string): Promise<boolean>;
  /** 소유자 이름이 prefix로 시작하는 참조를 모두 뺀다(백업 복원 전 정리). 지운 사진 수. */
  releaseOwners(prefix: string): Promise<number>;
  /** 소유자 없는 사진과 정보 없이 남은 원본·썸네일을 지운다. 지운 사진 수 + 고아 키 수. */
  gc(): Promise<number>;
  /** 사진이 늘거나 줄 때 알림 */
  subscribe(listener: StoreListener): () => void;
}

// ─── store 정의 ─────────────────────────────────────────

/** jsdom·Node·브라우저의 Blob 구현이 달라 instanceof 대신 모양으로 검사한다. */
const blobSchema = z.custom<Blob>(
  (v) =>
    typeof v === 'object' &&
    v !== null &&
    typeof (v as Blob).size === 'number' &&
    typeof (v as Blob).arrayBuffer === 'function',
  { message: 'Blob이 아닙니다' },
);

export const mediaInfoSchema = z.object({
  id: z.string().min(1),
  type: z.string(),
  size: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  createdAt: z.string(),
  owners: z.array(z.string().min(1)),
});

/** 사진 정보(키 = media id) */
export const mediaInfoStore = defineStore<MediaInfo>({
  kind: 'keyed',
  name: '_media.info',
  version: 1,
  schema: mediaInfoSchema,
});
/** 원본 Blob(키 = media id) */
export const mediaBlobStore = defineStore<Blob>({
  kind: 'keyed',
  name: '_media.blob',
  version: 1,
  schema: blobSchema,
});
/** 썸네일 Blob(키 = media id) */
export const mediaThumbStore = defineStore<Blob>({
  kind: 'keyed',
  name: '_media.thumb',
  version: 1,
  schema: blobSchema,
});

export const MEDIA_STORES = [mediaInfoStore, mediaBlobStore, mediaThumbStore] as const;

// ─── 구현 ───────────────────────────────────────────────

export interface MediaStoreOptions {
  codec?: ImageCodec;
  thumb?: ThumbSpec;
  now?: () => Date;
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

export function createMediaStore(storage: Storage, opts: MediaStoreOptions = {}): MediaStore {
  const codec = opts.codec ?? browserImageCodec;
  const spec = opts.thumb ?? DEFAULT_THUMB;
  const now = opts.now ?? (() => new Date());

  let ready: Promise<void> | null = null;
  const init = () =>
    (ready ??= storage.register([...MEDIA_STORES]).catch((e: unknown) => {
      ready = null; // 다음 호출에서 다시 시도
      throw e;
    }));
  const infos = () => storage.keyed(mediaInfoStore);
  const blobs = () => storage.keyed(mediaBlobStore);
  const thumbs = () => storage.keyed(mediaThumbStore);

  // 참조 수 읽기-수정-쓰기가 겹치지 않게 바꾸는 작업은 한 줄로 세운다.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(async () => {
      await init();
      return task();
    });
    queue = run.catch(() => undefined);
    return run;
  };

  const remove = async (id: MediaId) => {
    // 정보를 먼저 지운다. 중간에 끊겨도 남는 것은 정보 없는 Blob뿐이고 gc가 치운다.
    await infos().delete(id);
    await blobs().delete(id);
    await thumbs().delete(id);
  };

  const api: MediaStore = {
    put(blob, o = {}) {
      return serial(async () => {
        if (o.id !== undefined && !ID_PATTERN.test(o.id))
          throw new MediaError(`사진 id 형식이 잘못됐습니다: ${o.id}`);
        if (o.id !== undefined) {
          const existing = await infos().get(o.id);
          if (existing) {
            if (o.owner && !existing.owners.includes(o.owner)) {
              existing.owners.push(o.owner);
              await infos().put(o.id, existing);
            }
            return existing;
          }
        }
        let analyzed: Awaited<ReturnType<ImageCodec['analyze']>>;
        try {
          analyzed = await codec.analyze(blob, spec);
        } catch (e) {
          throw new MediaError(`이미지를 읽지 못했습니다: ${(e as Error).message ?? e}`);
        }
        const id = o.id ?? createId('m');
        const info: MediaInfo = {
          id,
          type: blob.type || 'application/octet-stream',
          size: blob.size,
          width: Math.max(1, Math.round(analyzed.width)),
          height: Math.max(1, Math.round(analyzed.height)),
          createdAt: o.createdAt ?? now().toISOString(),
          owners: o.owner ? [o.owner] : [],
        };
        // Blob을 먼저, 정보를 마지막에 쓴다(정보가 있으면 Blob도 있다).
        await blobs().put(id, blob);
        await thumbs().put(id, analyzed.thumb);
        await infos().put(id, info);
        return info;
      });
    },
    async get(id) {
      await init();
      return blobs().get(id);
    },
    async thumb(id) {
      await init();
      return thumbs().get(id);
    },
    async info(id) {
      await init();
      return infos().get(id);
    },
    async list() {
      await init();
      return (await infos().list()).map((e) => e.value);
    },
    retain(id, owner) {
      return serial(async () => {
        const info = await infos().get(id);
        if (!info) throw new MediaError(`없는 사진입니다: ${id}`);
        if (info.owners.includes(owner)) return;
        info.owners.push(owner);
        await infos().put(id, info);
      });
    },
    release(id, owner) {
      return serial(async () => {
        const info = await infos().get(id);
        if (!info) return false;
        const owners = info.owners.filter((o) => o !== owner);
        if (owners.length > 0) {
          if (owners.length !== info.owners.length) await infos().put(id, { ...info, owners });
          return false;
        }
        await remove(id);
        return true;
      });
    },
    releaseOwners(prefix) {
      return serial(async () => {
        let removed = 0;
        for (const { id, value } of await infos().list()) {
          const owners = value.owners.filter((o) => !o.startsWith(prefix));
          if (owners.length === value.owners.length) continue;
          if (owners.length === 0) {
            await remove(id);
            removed++;
          } else await infos().put(id, { ...value, owners });
        }
        return removed;
      });
    },
    gc() {
      return serial(async () => {
        let removed = 0;
        const live = new Set<string>();
        for (const { id, value } of await infos().list()) {
          if (value.owners.length === 0) {
            await remove(id);
            removed++;
          } else live.add(id);
        }
        // 정보 없이 남은 Blob(쓰다가 끊긴 경우). 형식이 깨진 항목도 키로 찾아 지운다.
        for (const def of [mediaBlobStore, mediaThumbStore]) {
          for (const [key] of await storage.backend.entries(def.name)) {
            if (live.has(key)) continue;
            await storage.backend.delete(def.name, key);
            removed++;
          }
        }
        if (removed) log.info(`사진 ${removed}개 정리`);
        return removed;
      });
    },
    subscribe(listener) {
      return storage.subscribe(mediaInfoStore.name, listener);
    },
  };
  return api;
}

const cache = new WeakMap<Storage, MediaStore>();

/** 저장소마다 하나인 media 저장소(브라우저 이미지 해석기). 기능 코드는 `mediaOf(getStorage())`. */
export function mediaOf(storage: Storage): MediaStore {
  let m = cache.get(storage);
  if (!m) cache.set(storage, (m = createMediaStore(storage)));
  return m;
}

// ─── 브라우저 이미지 해석기 ─────────────────────────────

/** createImageBitmap + (Offscreen)Canvas로 크기를 읽고 썸네일을 만든다. */
export const browserImageCodec: ImageCodec = {
  async analyze(blob, spec) {
    if (typeof createImageBitmap !== 'function')
      throw new Error('이 환경에서는 이미지를 해석할 수 없습니다');
    const bitmap = await createImageBitmap(blob);
    try {
      const { width, height } = bitmap;
      const t = thumbDimensions(width, height, spec);
      let thumb: Blob;
      if (typeof OffscreenCanvas === 'function') {
        const canvas = new OffscreenCanvas(t.width, t.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('canvas를 쓸 수 없습니다');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bitmap, 0, 0, t.width, t.height);
        thumb = await canvas.convertToBlob({ type: 'image/webp', quality: 0.82 });
      } else {
        const canvas = document.createElement('canvas');
        canvas.width = t.width;
        canvas.height = t.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('canvas를 쓸 수 없습니다');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bitmap, 0, 0, t.width, t.height);
        thumb = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('썸네일을 만들지 못했습니다'))),
            'image/webp',
            0.82,
          ),
        );
      }
      return { width, height, thumb };
    } finally {
      bitmap.close();
    }
  },
};
