import { createId, createLogger } from '@uma/core';
import type { BackupPayload, BackupSlice } from '@uma/schema';
import type { KeyedStore, MediaStore } from '@uma/storage';
import {
  NAME_MAX,
  OWNER_PREFIX,
  ownerOf,
  screenItemSchema,
  type ScreenEntry,
  type ScreenItem,
  type ScreenSource,
} from './store.ts';

const log = createLogger('screens');

/** 한 장 상한(원본 그대로 보관하므로 너무 큰 파일은 받지 않는다) */
export const MAX_BYTES = 40 * 1024 * 1024;

export interface ScreensDeps {
  items: KeyedStore<ScreenItem>;
  media: MediaStore;
  now?: () => Date;
}

export interface AddResult {
  added: ScreenEntry[];
  /** 이미지가 아니거나 읽지 못한 파일 */
  rejected: number;
  /** 너무 큰 파일 */
  tooLarge: number;
}

export const isImageFile = (f: Blob) => f.type.startsWith('image/');

/** 붙여넣기 기본 이름(image.png 같은 이름) */
const GENERIC_NAME = /^(image|clipboard|screenshot)?\.?(png|jpe?g|webp|gif|bmp)?$/i;

function displayName(file: Blob): string {
  const name = (file as File).name ?? '';
  return GENERIC_NAME.test(name) ? '' : name.slice(0, NAME_MAX);
}

/** 사진을 보관한다. 한 장씩 media에 넣고 레코드를 쓴다(실패한 장은 건너뜀). */
export async function addScreens(
  deps: ScreensDeps,
  files: readonly Blob[],
  source: ScreenSource,
): Promise<AddResult> {
  const now = deps.now ?? (() => new Date());
  const result: AddResult = { added: [], rejected: 0, tooLarge: 0 };
  for (const file of files) {
    if (!isImageFile(file)) {
      result.rejected++;
      continue;
    }
    if (file.size > MAX_BYTES) {
      result.tooLarge++;
      continue;
    }
    const id = createId('s');
    let mediaId: string | null = null;
    try {
      const info = await deps.media.put(file, { owner: ownerOf(id) });
      mediaId = info.id;
      const value: ScreenItem = {
        mediaId,
        name: displayName(file),
        createdAt: now().toISOString(),
        tags: [],
        memo: '',
        width: info.width,
        height: info.height,
        size: info.size,
        source,
      };
      await deps.items.put(id, value);
      result.added.push({ id, value });
    } catch (e) {
      log.warn('사진을 보관하지 못했습니다', (e as Error).message);
      if (mediaId) await deps.media.release(mediaId, ownerOf(id)).catch(() => undefined);
      result.rejected++;
    }
  }
  return result;
}

/** 레코드를 지우고 사진 참조를 놓는다(다른 기능이 쓰지 않으면 사진도 지워진다). */
export async function removeScreens(deps: ScreensDeps, ids: readonly string[]): Promise<number> {
  let removed = 0;
  for (const id of ids) {
    const item = await deps.items.get(id);
    await deps.items.delete(id);
    if (item) {
      await deps.media.release(item.mediaId, ownerOf(id));
      removed++;
    }
  }
  return removed;
}

export type ScreenPatch = Partial<Pick<ScreenItem, 'name' | 'tags' | 'memo'>>;

export async function updateScreen(
  deps: ScreensDeps,
  id: string,
  patch: ScreenPatch,
): Promise<ScreenItem | null> {
  const item = await deps.items.get(id);
  if (!item) return null;
  const next = { ...item, ...patch };
  await deps.items.put(id, next);
  return next;
}

/** 레코드가 가리키지 않는 '보관함 소유' 참조를 정리한다(앱 시작 때 한 번). */
export async function reconcileScreens(deps: ScreensDeps): Promise<number> {
  const live = new Set((await deps.items.list()).map((e) => ownerOf(e.id)));
  let released = 0;
  for (const info of await deps.media.list()) {
    for (const owner of info.owners) {
      if (owner.startsWith(OWNER_PREFIX) && !live.has(owner)) {
        await deps.media.release(info.id, owner);
        released++;
      }
    }
  }
  return released;
}

// ─── 백업 ───────────────────────────────────────────────

const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/avif': 'avif',
};

interface BackupDataV1 {
  items: { id: string; value: ScreenItem; media: string }[];
}

function parseBackup(payload: BackupPayload): BackupDataV1 {
  if (payload.version !== 1) throw new Error(`알 수 없는 보관함 백업 형식(v${payload.version})`);
  const data = payload.data as Partial<BackupDataV1> | null;
  if (!data || !Array.isArray(data.items)) throw new Error('보관함 백업 형식이 잘못됐습니다');
  const paths = new Set((payload.media ?? []).map((m) => m.path));
  const ids = new Set<string>();
  return {
    items: data.items.map((row, i) => {
      if (!row || typeof row.id !== 'string' || !row.id || ids.has(row.id))
        throw new Error(`보관함 백업 ${i + 1}번째 항목의 id가 잘못됐습니다`);
      ids.add(row.id);
      const value = screenItemSchema.parse(row.value);
      if (typeof row.media !== 'string' || !paths.has(row.media))
        throw new Error(`보관함 백업 ${i + 1}번째 항목의 사진이 없습니다`);
      return { id: row.id, value, media: row.media };
    }),
  };
}

/** 보관함 BackupSlice: 레코드는 data, 원본 사진은 media/screens/<mediaId>.<확장자> */
export function screensBackupSlice(getDeps: () => ScreensDeps): BackupSlice {
  return {
    id: 'screens',
    title: '스크린샷 보관함',
    version: 1,
    async export() {
      const deps = getDeps();
      const items: BackupDataV1['items'] = [];
      const media: NonNullable<BackupPayload['media']> = [];
      for (const { id, value } of await deps.items.list()) {
        const blob = await deps.media.get(value.mediaId);
        if (!blob) continue; // 사진이 사라진 레코드는 백업하지 않는다
        const path = `${value.mediaId}.${EXT[blob.type] ?? 'bin'}`;
        items.push({ id, value, media: path });
        media.push({ path, blob });
      }
      return { version: 1, data: { items } satisfies BackupDataV1, media };
    },
    async validate(payload) {
      parseBackup(payload);
    },
    async import(payload) {
      const deps = getDeps();
      const data = parseBackup(payload);
      const blobs = new Map((payload.media ?? []).map((m) => [m.path, m.blob]));
      // 기존 보관함을 비우고 그 참조를 놓는다(다른 기능이 쓰는 사진은 남는다).
      await deps.items.clear();
      await deps.media.releaseOwners(OWNER_PREFIX);
      for (const { id, value, media } of data.items) {
        try {
          const info = await deps.media.put(blobs.get(media)!, {
            id: value.mediaId,
            owner: ownerOf(id),
            createdAt: value.createdAt,
          });
          await deps.items.put(id, { ...value, mediaId: info.id });
        } catch (e) {
          log.warn(`백업 사진을 복원하지 못했습니다: ${media}`, (e as Error).message);
        }
      }
    },
  };
}
