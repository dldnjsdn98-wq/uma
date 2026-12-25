import { createId, createLogger } from '@uma/core';
import type { BackupPayload, BackupSlice } from '@uma/schema';
import { MediaError, type KeyedStore, type MediaStore } from '@uma/storage';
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
  /** 이미지지만 저장하지 못한 파일(저장 공간 부족 등) */
  failed: number;
}

export const isImageFile = (f: Blob) => f.type.startsWith('image/');

/** 붙여넣기 기본 이름(image.png 같은 이름) */
const GENERIC_NAME = /^(image|clipboard|screenshot)?\.?(png|jpe?g|webp|gif|bmp)?$/i;

function displayName(file: Blob): string {
  const name = (file as File).name ?? '';
  return GENERIC_NAME.test(name) ? '' : name.slice(0, NAME_MAX);
}

/**
 * 사진은 넣었지만 레코드는 아직 쓰지 않았을 수 있는 소유자. 정리(`reconcileScreens`)가 고아로 보고
 * 지우지 않게 표시한다(D297). 잠그지 않으므로 여러 장을 더하는 동안 다른 작업이 기다리지 않는다.
 */
const adding = new Set<string>();

async function whileAdding<T>(owner: string, task: () => Promise<T>): Promise<T> {
  adding.add(owner);
  try {
    return await task();
  } finally {
    adding.delete(owner);
  }
}

/** 사진을 보관한다. 한 장씩 media에 넣고 레코드를 쓴다(실패한 장은 건너뜀). */
export async function addScreens(
  deps: ScreensDeps,
  files: readonly Blob[],
  source: ScreenSource,
): Promise<AddResult> {
  const now = deps.now ?? (() => new Date());
  const result: AddResult = { added: [], rejected: 0, tooLarge: 0, failed: 0 };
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
    const owner = ownerOf(id);
    await whileAdding(owner, async () => {
      let mediaId: string | null = null;
      try {
        const info = await deps.media.put(file, { owner });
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
        if (mediaId) await deps.media.release(mediaId, owner).catch(() => undefined);
        if (e instanceof MediaError) result.rejected++;
        else result.failed++;
      }
    });
  }
  return result;
}

let last: Promise<unknown> = Promise.resolve();

/** 레코드 수정과 삭제를 한 줄로 실행한다(읽고 쓰는 사이에 다른 것이 끼면 앞의 변경을 덮는다). */
function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = last.then(task);
  last = run.catch(() => undefined);
  return run;
}

/** 레코드를 지우고 사진 참조를 놓는다(다른 기능이 쓰지 않으면 사진도 지워진다). */
export async function removeScreens(deps: ScreensDeps, ids: readonly string[]): Promise<number> {
  let removed = 0;
  for (const id of ids)
    await serial(async () => {
      const item = await deps.items.get(id);
      await deps.items.delete(id);
      if (item) {
        await deps.media.release(item.mediaId, ownerOf(id));
        removed++;
      }
    });
  return removed;
}

export type ScreenPatch = Partial<Pick<ScreenItem, 'name' | 'tags' | 'memo'>>;

/**
 * 항목을 고친다. 지금 값에 따라 달라지는 수정(태그 더하기·빼기)은 함수로 넘겨 저장된 최신 값에서 계산한다
 * (null이면 바꿀 것이 없어 저장하지 않는다).
 */
export function updateScreen(
  deps: ScreensDeps,
  id: string,
  patch: ScreenPatch | ((item: ScreenItem) => ScreenPatch | null),
): Promise<ScreenItem | null> {
  return serial(async () => {
    const item = await deps.items.get(id);
    if (!item) return null;
    const change = typeof patch === 'function' ? patch(item) : patch;
    if (!change) return item;
    const next = { ...item, ...change };
    await deps.items.put(id, next);
    return next;
  });
}

/** 레코드가 가리키지 않는 '보관함 소유' 참조를 정리한다(앱 시작 때 한 번). */
export async function reconcileScreens(deps: ScreensDeps): Promise<number> {
  // 순서가 중요하다: 사진 목록 → 더하는 중인 것 → 레코드. 목록에 있는 사진은 레코드가 이미 있거나 더하는 중이다
  const infos = await deps.media.list();
  const live = new Set(adding);
  for (const e of await deps.items.list()) live.add(ownerOf(e.id));
  let released = 0;
  for (const info of infos) {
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
      const old = new Map((await deps.items.list()).map((e) => [e.id, e.value]));
      const incoming = new Set(data.items.map((i) => i.id));

      // 1) 새 항목을 먼저 모두 넣는다(옛 보관함은 그대로라 중간에 실패해도 비지 않는다).
      const failed: string[] = [];
      const restored = new Map<string, string>(); // 항목 id → 새 사진 id
      for (const { id, value, media } of data.items) {
        try {
          const owner = ownerOf(id);
          await whileAdding(owner, async () => {
            const info = await deps.media.put(blobs.get(media)!, {
              id: value.mediaId,
              owner,
              createdAt: value.createdAt,
            });
            await deps.items.put(id, { ...value, mediaId: info.id });
            restored.set(id, info.id);
          });
        } catch (e) {
          failed.push(media);
          log.warn(`백업 사진을 복원하지 못했습니다: ${media}`, (e as Error).message);
        }
      }

      // 2) 그다음 옛 참조를 놓는다: 백업에 없는 항목, 같은 id라도 사진이 바뀐 항목.
      //    복원에 실패한 id의 옛 항목은 그대로 둔다(다른 기능이 쓰는 사진도 남는다).
      for (const [id, value] of old) {
        if (!incoming.has(id)) {
          await deps.items.delete(id);
          await deps.media.release(value.mediaId, ownerOf(id));
        } else {
          const now = restored.get(id);
          if (now && now !== value.mediaId) await deps.media.release(value.mediaId, ownerOf(id));
        }
      }
      // 레코드 없이 남은 보관함 참조 정리
      await reconcileScreens(deps);

      // 3) 하나라도 실패하면 알린다(저장소 전체 되돌리기는 restoreBackup이 한다)
      if (failed.length) throw new Error(`보관함 사진 ${failed.length}장을 복원하지 못했습니다`);
    },
  };
}
