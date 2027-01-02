import { kstDate } from '@uma/core';
import type { BackupPayload, BackupSlice, StoreDefinition } from '@uma/schema';
import type { PreparedRestore, Storage, StoreDump } from './storage.ts';

export type { BackupMedia, BackupPayload, BackupSlice } from '@uma/schema';

/**
 * store 몇 개를 그대로 백업하는 기본 BackupSlice.
 * 사진(Blob) 같은 media가 없는 기능은 이것만으로 충분하다.
 * 형식: data = { [storeName]: { version, entries } } — 복원할 때 store 마이그레이션 체인을 그대로 쓴다.
 */
export function storeBackupSlice(
  storage: Storage | (() => Storage),
  opts: { id: string; title: string; stores: readonly StoreDefinition<any>[] }, // eslint-disable-line @typescript-eslint/no-explicit-any
): BackupSlice {
  const get = typeof storage === 'function' ? storage : () => storage;
  const prepare = (payload: BackupPayload): PreparedRestore[] => {
    if (payload.version > 1) throw new Error(`"${opts.title}" 백업 형식이 더 새 버전입니다`);
    // 아는 store가 하나도 없으면 망가진 파일로 본다(그대로 두면 모두 비우고 성공으로 끝난다).
    // 일부만 없으면 그 store가 생기기 전의 백업이라 비운다
    const data = Object.entries(
      typeof payload.data === 'object' && payload.data !== null ? payload.data : {},
    );
    const dumps = new Map(data as [string, StoreDump][]);
    if (!opts.stores.some((def) => dumps.has(def.name)))
      throw new Error(`"${opts.title}" 백업 형식이 잘못됐습니다`);
    return opts.stores.map((def) =>
      get().prepareRestore(
        def,
        dumps.has(def.name) ? dumps.get(def.name)! : { version: def.version, entries: [] },
      ),
    );
  };
  return {
    id: opts.id,
    title: opts.title,
    version: 1,
    async export() {
      const dumps = await get().dumpMany(opts.stores);
      const data: Record<string, StoreDump> = Object.fromEntries(
        opts.stores.map((def, i) => [def.name, dumps[i]!]),
      );
      return { version: 1, data };
    },
    async validate(payload) {
      prepare(payload);
    },
    async import(payload) {
      // 모든 store를 먼저 마이그레이션·검증(예외가 나면 아무것도 바꾸지 않음)한 뒤 한 트랜잭션으로 교체한다.
      await get().commitRestoreMany(prepare(payload));
    },
  };
}

// ─── 백업 수집기 (ZIP 묶기·풀기는 T02가 이 위에 만든다) ───────────

export const BACKUP_FORMAT = 'uma-gongbang-backup';
export const BACKUP_FORMAT_VERSION = 1;

export interface BackupManifest {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  /** ISO 시각(UTC) */
  createdAt: string;
  /** KST 날짜(파일 이름·표시용) */
  createdDateKst: string;
  app?: { version?: string; platform?: string };
  slices: { id: string; title: string; version: number; mediaCount: number }[];
}

export interface CollectedBackup {
  manifest: BackupManifest;
  payloads: Map<string, BackupPayload>;
}

/** 등록된 slice에서 백업 내용을 모은다. only를 주면 그 slice만(부분 내보내기). */
export async function collectBackup(
  slices: readonly BackupSlice[],
  opts: { only?: readonly string[]; app?: BackupManifest['app']; now?: Date } = {},
): Promise<CollectedBackup> {
  const now = opts.now ?? new Date();
  const chosen = opts.only ? slices.filter((s) => opts.only!.includes(s.id)) : slices;
  const payloads = new Map<string, BackupPayload>();
  for (const s of chosen) payloads.set(s.id, await s.export());
  return {
    manifest: {
      format: BACKUP_FORMAT,
      formatVersion: BACKUP_FORMAT_VERSION,
      createdAt: now.toISOString(),
      createdDateKst: kstDate(now),
      ...(opts.app ? { app: opts.app } : {}),
      slices: chosen.map((s) => ({
        id: s.id,
        title: s.title,
        version: s.version,
        mediaCount: payloads.get(s.id)?.media?.length ?? 0,
      })),
    },
    payloads,
  };
}

export interface RestoreReport {
  restored: string[];
  /** 백업에는 있지만 이 앱에 없는 기능 */
  unknown: string[];
}

export class BackupError extends Error {
  override name = 'BackupError';
}

/**
 * 모은 백업을 각 slice에 돌려준다. 버전·형식을 먼저 모두 확인하고, 문제가 있으면 아무것도 바꾸지 않는다.
 */
export async function restoreBackup(
  slices: readonly BackupSlice[],
  backup: CollectedBackup,
  opts: {
    only?: readonly string[];
    /**
     * 주면 가져오기 전에 저장소 전체(사진 포함)를 떠 두고, 어느 slice든 교체 중 실패하면 그 상태로 되돌린다.
     * 없으면 slice마다 따로 원자적이다(앞 slice는 바뀐 채 남을 수 있음).
     */
    storage?: Pick<Storage, 'snapshot' | 'restoreSnapshot'>;
  } = {},
): Promise<RestoreReport> {
  const { manifest, payloads } = backup;
  if (manifest?.format !== BACKUP_FORMAT) throw new BackupError('인자 공방 백업 파일이 아닙니다');
  if (manifest.formatVersion > BACKUP_FORMAT_VERSION)
    throw new BackupError('더 새 버전 앱에서 만든 백업입니다. 앱을 업데이트하세요');

  const byId = new Map(slices.map((s) => [s.id, s]));
  const plan: [BackupSlice, BackupPayload][] = [];
  const unknown: string[] = [];
  for (const entry of manifest.slices) {
    if (opts.only && !opts.only.includes(entry.id)) continue;
    const slice = byId.get(entry.id);
    const payload = payloads.get(entry.id);
    if (!slice) {
      unknown.push(entry.id);
      continue;
    }
    if (!payload) throw new BackupError(`"${entry.title}" 데이터가 백업에 없습니다`);
    if (payload.version > slice.version)
      throw new BackupError(`"${slice.title}" 데이터가 더 새 버전 형식입니다. 앱을 업데이트하세요`);
    plan.push([slice, payload]);
  }
  // 모든 slice를 먼저 검증한다. 하나라도 실패하면 아무것도 바꾸지 않는다.
  for (const [slice, payload] of plan) {
    try {
      await slice.validate?.(payload);
    } catch (e) {
      throw new BackupError(`"${slice.title}" 데이터가 올바르지 않습니다: ${(e as Error).message}`);
    }
  }
  const snapshot = opts.storage ? await opts.storage.snapshot() : null;
  for (const [slice, payload] of plan) {
    try {
      await slice.import(payload);
    } catch (e) {
      if (!snapshot || !opts.storage) throw e;
      let kept: string[];
      try {
        kept = await opts.storage.restoreSnapshot(snapshot);
      } catch (rollback) {
        throw new BackupError(
          `"${slice.title}" 가져오기에 실패했고 되돌리지도 못했습니다: ${(rollback as Error).message}`,
        );
      }
      const left = kept.length
        ? '. 다른 탭이 새 버전으로 바꾼 데이터는 그대로 두었으니 새로고침하세요'
        : '';
      throw new BackupError(
        `"${slice.title}" 가져오기에 실패해 가져오기 전 상태로 되돌렸습니다${left}: ${(e as Error).message}`,
      );
    }
  }
  return { restored: plan.map(([s]) => s.id), unknown };
}
