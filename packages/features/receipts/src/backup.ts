/**
 * 영수증 백업(BackupSlice `receipts`): 형식 검사, 내보내기, 복원.
 */
import type { BackupPayload, BackupSlice, MediaId } from '@uma/schema';
import { reconcileLocked } from './actions.ts';
import { ownerOf, stateSchema, workSchema, type ReceiptsState, type Work } from './store.ts';
import { dropLost, mediaOfWork, releaseQuiet, serial, type ReceiptsDeps } from './work-store.ts';

const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/avif': 'avif',
};

interface BackupDataV1 {
  state: ReceiptsState;
  works: { id: string; value: Work }[];
  /** media id → 백업 안 경로 */
  media: Record<string, string>;
}

function parseBackup(payload: BackupPayload): BackupDataV1 {
  if (payload.version !== 1) throw new Error(`알 수 없는 영수증 백업 형식(v${payload.version})`);
  const data = payload.data as Partial<BackupDataV1> | null;
  if (!data || !Array.isArray(data.works) || typeof data.media !== 'object' || !data.media)
    throw new Error('영수증 백업 형식이 잘못됐습니다');
  const paths = new Set((payload.media ?? []).map((m) => m.path));
  const ids = new Set<string>();
  const works = data.works.map((row, i) => {
    if (!row || typeof row.id !== 'string' || !row.id || ids.has(row.id))
      throw new Error(`영수증 백업 ${i + 1}번째 작업의 id가 잘못됐습니다`);
    ids.add(row.id);
    const value = workSchema.parse(row.value);
    for (const mid of mediaOfWork(value)) {
      const p = data.media![mid];
      if (typeof p !== 'string' || !paths.has(p))
        throw new Error(`영수증 백업 ${i + 1}번째 작업의 사진이 없습니다`);
    }
    return { id: row.id, value };
  });
  const state = stateSchema.parse(data.state);
  return {
    state: { ...state, active: state.active && ids.has(state.active) ? state.active : null },
    works,
    media: data.media as Record<string, string>,
  };
}

/** 백업의 사진을 모두 넣는다. 하나라도 실패하면 이번에 더한 참조만 놓고 던진다(옛 작업·사진은 그대로다) */
async function putMedia(deps: ReceiptsDeps, data: BackupDataV1, blobs: ReadonlyMap<string, Blob>) {
  const added: { mid: MediaId; workId: string }[] = [];
  try {
    for (const { id: workId, value } of data.works)
      for (const mid of mediaOfWork(value)) {
        const owner = ownerOf(workId);
        if ((await deps.media.info(mid))?.owners.includes(owner)) continue;
        await deps.media.put(blobs.get(data.media[mid]!)!, { id: mid, owner });
        added.push({ mid, workId });
      }
  } catch (e) {
    for (const { mid, workId } of added) await releaseQuiet(deps, mid, workId);
    throw new Error(`영수증 사진을 복원하지 못했습니다: ${(e as Error).message}`, { cause: e });
  }
}

/** BackupSlice `receipts`: 작업·번호는 data, 원본·합성본은 media/receipts/<mediaId>.<확장자> */
export function receiptsBackupSlice(getDeps: () => ReceiptsDeps): BackupSlice {
  return {
    id: 'receipts',
    title: '영수증 작업',
    version: 1,
    async export() {
      const deps = getDeps();
      const works: BackupDataV1['works'] = [];
      const paths: Record<string, string> = {};
      const media: NonNullable<BackupPayload['media']> = [];
      const blobs = new Map<MediaId, Blob>();
      // 작업마다 잠금 안에서 읽는다: 그사이 지우거나 고친 작업의 사진을 사라진 것으로 보지 않게
      const add = async (id: string) => {
        const value = await deps.works.get(id);
        if (!value) return;
        for (const mid of mediaOfWork(value)) {
          const blob = blobs.get(mid) ?? (await deps.media.get(mid));
          if (blob) blobs.set(mid, blob);
        }
        // 사라진 사진만 빼고 작업은 남긴다(앱 시작 때 정리와 같은 규칙)
        const kept = dropLost(value, new Set(blobs.keys()));
        for (const mid of mediaOfWork(kept)) {
          if (paths[mid]) continue;
          const blob = blobs.get(mid)!;
          paths[mid] = `${mid}.${EXT[blob.type] ?? 'bin'}`;
          media.push({ path: paths[mid], blob });
        }
        works.push({ id, value: kept });
      };
      for (const { id } of await deps.works.list()) await serial(deps, () => add(id));
      const state = await deps.state.get();
      return { version: 1, data: { state, works, media: paths } satisfies BackupDataV1, media };
    },
    async validate(payload) {
      parseBackup(payload);
    },
    async import(payload) {
      const deps = getDeps();
      const data = parseBackup(payload);
      const blobs = new Map((payload.media ?? []).map((m) => [m.path, m.blob]));
      await serial(deps, async () => {
        // 옛 작업은 새 작업이 모두 들어간 뒤에 정리한다. 실패하면 던져 restoreBackup이 전체를 되돌리게 한다
        await putMedia(deps, data, blobs);
        for (const { id, value } of data.works) await deps.works.put(id, value);
        await deps.state.set(data.state);
        const incoming = new Set(data.works.map((w) => w.id));
        for (const { id } of await deps.works.list())
          if (!incoming.has(id)) await deps.works.delete(id);
        await reconcileLocked(deps);
      });
    },
  };
}
