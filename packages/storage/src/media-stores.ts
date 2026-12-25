import { z } from 'zod';
import type { MediaId } from '@uma/schema';
import { defineStore } from './define.ts';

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
