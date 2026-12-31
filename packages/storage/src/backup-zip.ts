import { strFromU8, strToU8, unzipSync, Zip, ZipDeflate, ZipPassThrough } from 'fflate';
import { z } from 'zod';
import type { BackupMedia, BackupPayload, BackupSlice } from '@uma/schema';
import {
  BACKUP_FORMAT,
  BackupError,
  collectBackup,
  restoreBackup,
  type BackupManifest,
  type CollectedBackup,
  type RestoreReport,
} from './backup.ts';

/**
 * 백업 ZIP 묶기·풀기(02 문서 4.2).
 *
 *   manifest.json            BackupManifest
 *   data/<sliceId>.json      { version, data, media: [path…] }
 *   media/<sliceId>/<path>   사진·파일 원본(압축하지 않고 그대로 저장)
 *
 * 내보내기는 스트리밍으로 묶어 사진이 많아도 메모리 피크가 작다.
 */

/** 가져오기 한도: 이보다 큰 백업은 손상·악성 파일로 보고 거부한다. */
export const BACKUP_LIMITS = {
  /** ZIP 안 파일 수 */
  maxEntries: 50_000,
  /** 풀었을 때 전체 크기 */
  maxTotalBytes: 2 * 1024 ** 3,
  /** data/*.json, manifest.json 하나의 크기 */
  maxJsonBytes: 256 * 1024 ** 2,
} as const;

const SLICE_ID = /^_?[a-z][a-z0-9-]*$/;
/** media 경로: 상대 경로, 각 마디는 영문·숫자·._- 만, '..' 금지 */
const MEDIA_PATH = /^(?!.*(?:^|\/)\.\.?(?:\/|$))[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/;

const manifestSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.number().int().positive(),
  createdAt: z.string(),
  createdDateKst: z.string(),
  app: z.object({ version: z.string().optional(), platform: z.string().optional() }).optional(),
  slices: z
    .array(
      z.object({
        id: z.string().regex(SLICE_ID),
        title: z.string(),
        version: z.number().int().nonnegative(),
        mediaCount: z.number().int().nonnegative(),
      }),
    )
    .refine((s) => new Set(s.map((x) => x.id)).size === s.length, '같은 영역이 두 번 있습니다'),
});

const dataFileSchema = z.object({
  version: z.number().int().nonnegative(),
  data: z.unknown(),
  media: z.array(z.string().regex(MEDIA_PATH)).optional(),
});

/** 미디어 경로가 안전한지(상대 경로, 상위 폴더 이동 없음). slice가 media path를 만들 때 확인용. */
export function isSafeMediaPath(path: string): boolean {
  return MEDIA_PATH.test(path);
}

const MIME: Record<string, string> = {
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  json: 'application/json',
  txt: 'text/plain',
};
const mimeOf = (path: string) => MIME[path.split('.').pop()?.toLowerCase() ?? ''] ?? '';

/** JSON 안의 __proto__ 키는 거부한다(프로토타입 오염 방지). */
function parseJson(bytes: Uint8Array, name: string): unknown {
  if (bytes.byteLength > BACKUP_LIMITS.maxJsonBytes) throw new BackupError(`${name}이 너무 큽니다`);
  try {
    return JSON.parse(strFromU8(bytes), (key, value: unknown) => {
      if (key === '__proto__') throw new Error('금지된 키');
      return value;
    });
  } catch {
    throw new BackupError(`${name}을 읽을 수 없습니다`);
  }
}

/** 모은 백업을 ZIP 하나로 묶는다. */
export async function packBackup(backup: CollectedBackup): Promise<Blob> {
  const parts: Uint8Array[] = [];
  let failure: Error | null = null;
  let finished!: () => void;
  const done = new Promise<void>((r) => (finished = r));
  const zip = new Zip((err, chunk, final) => {
    if (err) failure = err;
    else parts.push(chunk);
    if (err || final) finished();
  });

  const addBytes = (name: string, bytes: Uint8Array, compress: boolean) => {
    const entry = compress ? new ZipDeflate(name, { level: 6 }) : new ZipPassThrough(name);
    zip.add(entry);
    entry.push(bytes, true);
  };

  addBytes('manifest.json', strToU8(JSON.stringify(backup.manifest, null, 2)), true);
  for (const entry of backup.manifest.slices) {
    const payload = backup.payloads.get(entry.id);
    if (!payload) throw new BackupError(`"${entry.title}" 데이터가 없습니다`);
    const media = payload.media ?? [];
    const seen = new Set<string>();
    for (const m of media) {
      if (!isSafeMediaPath(m.path)) throw new BackupError(`잘못된 파일 경로: ${m.path}`);
      if (seen.has(m.path)) throw new BackupError(`파일 경로 중복: ${m.path}`);
      seen.add(m.path);
    }
    const file = { version: payload.version, data: payload.data, media: media.map((m) => m.path) };
    addBytes(`data/${entry.id}.json`, strToU8(JSON.stringify(file)), true);
    // 사진은 하나씩 읽어 바로 넘긴다(이미 압축된 형식이라 다시 압축하지 않음).
    for (const m of media) {
      addBytes(`media/${entry.id}/${m.path}`, new Uint8Array(await m.blob.arrayBuffer()), false);
    }
  }
  zip.end();
  await done;
  if (failure) throw failure;
  return new Blob(parts as BlobPart[], { type: 'application/zip' });
}

/** ZIP을 풀어 검증한 뒤 백업 내용으로 돌려준다. 형식이 틀리면 BackupError. */
export async function unpackBackup(file: Blob): Promise<CollectedBackup> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let entries = 0;
  let total = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        entries += 1;
        total += f.originalSize;
        if (entries > BACKUP_LIMITS.maxEntries || total > BACKUP_LIMITS.maxTotalBytes)
          throw new BackupError('백업 파일이 너무 큽니다');
        const json = f.name === 'manifest.json' || f.name.startsWith('data/');
        // JSON은 풀기 전에 거른다. 적힌 크기를 속여도 fflate는 그 크기까지만 푼다
        if (json && f.originalSize > BACKUP_LIMITS.maxJsonBytes)
          throw new BackupError('백업 파일이 너무 큽니다');
        return json || f.name.startsWith('media/');
      },
    });
  } catch (e) {
    if (e instanceof BackupError) throw e;
    throw new BackupError('ZIP 파일을 열 수 없습니다');
  }

  const manifestBytes = files['manifest.json'];
  if (!manifestBytes) throw new BackupError('인자 공방 백업 파일이 아닙니다');
  const rawManifest = parseJson(manifestBytes, 'manifest.json');
  if ((rawManifest as { format?: unknown })?.format !== BACKUP_FORMAT)
    throw new BackupError('인자 공방 백업 파일이 아닙니다');
  const parsed = manifestSchema.safeParse(rawManifest);
  if (!parsed.success) throw new BackupError('백업 목록(manifest.json)이 손상되었습니다');
  const manifest = parsed.data as BackupManifest;

  const payloads = new Map<string, BackupPayload>();
  for (const entry of manifest.slices) {
    const raw = files[`data/${entry.id}.json`];
    if (!raw) throw new BackupError(`"${entry.title}" 데이터가 백업에 없습니다`);
    const df = dataFileSchema.safeParse(parseJson(raw, `data/${entry.id}.json`));
    if (!df.success) throw new BackupError(`"${entry.title}" 데이터가 손상되었습니다`);
    const media: BackupMedia[] = [];
    for (const path of df.data.media ?? []) {
      const blobBytes = files[`media/${entry.id}/${path}`];
      if (!blobBytes) throw new BackupError(`"${entry.title}" 사진이 빠졌습니다: ${path}`);
      media.push({ path, blob: new Blob([blobBytes as BlobPart], { type: mimeOf(path) }) });
    }
    payloads.set(entry.id, {
      version: df.data.version,
      data: df.data.data,
      ...(df.data.media ? { media } : {}),
    });
  }
  return { manifest, payloads };
}

export interface ExportedBackup {
  blob: Blob;
  fileName: string;
  manifest: BackupManifest;
}

/** 백업 파일 이름: 인자공방-백업-2026-12-10.zip, 부분이면 인자공방-백업-보유 목록-2026-12-10.zip */
export function backupFileName(
  manifest: Pick<BackupManifest, 'createdDateKst' | 'slices'>,
  opts: { partial?: boolean; prefix?: string } = {},
): string {
  const prefix = opts.prefix ?? '인자공방-백업';
  const scope =
    opts.partial && manifest.slices.length === 1
      ? `-${manifest.slices[0]!.title.replace(/[\\/:*?"<>|\s]+/g, '')}`
      : opts.partial
        ? '-부분'
        : '';
  return `${prefix}${scope}-${manifest.createdDateKst}.zip`;
}

/** slice를 모아 ZIP으로 내보낸다. only를 주면 그 영역만(부분 내보내기). */
export async function exportBackup(
  slices: readonly BackupSlice[],
  opts: Parameters<typeof collectBackup>[1] & { fileNamePrefix?: string } = {},
): Promise<ExportedBackup> {
  const collected = await collectBackup(slices, opts);
  const blob = await packBackup(collected);
  const partial = !!opts.only && collected.manifest.slices.length < slices.length;
  return {
    blob,
    manifest: collected.manifest,
    fileName: backupFileName(collected.manifest, {
      partial,
      ...(opts.fileNamePrefix ? { prefix: opts.fileNamePrefix } : {}),
    }),
  };
}

/** ZIP을 풀어 각 slice에 돌려준다(검증 → 교체). 화면에서 확인을 받으려면 unpackBackup → restoreBackup으로 나눠 쓴다. */
export async function importBackup(
  slices: readonly BackupSlice[],
  file: Blob,
  opts: Parameters<typeof restoreBackup>[2] = {},
): Promise<RestoreReport> {
  return restoreBackup(slices, await unpackBackup(file), opts);
}
