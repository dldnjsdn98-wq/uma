import { createLogger } from '@uma/core';
import type { SingleStore } from '@uma/storage';
import { addScreens, type AddResult, type ScreensDeps } from './actions.ts';
import { SEEN_MAX, type FolderImportSettings } from './store.ts';

const log = createLogger('screens');

/**
 * 스크린샷 폴더 자동 가져오기(T10b). 폴더 감시는 플랫폼(`platform.folderWatch`, 데스크톱 main)이 하고,
 * 여기서는 켬/끔에 따라 감시를 시작·멈추고, 받은 파일을 중복 없이 보관함에 넣는다.
 */

/** 같은 파일 표시: 이름+크기+수정 시각의 해시(53비트, 16진수) */
export function folderFileKey(f: Pick<File, 'name' | 'size' | 'lastModified'>): string {
  const text = `${f.name}\u0000${f.size}\u0000${f.lastModified}`;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

export interface FolderImportResult extends AddResult {
  /** 이미 받은 파일이라 건너뜀 */
  duplicate: number;
}

/**
 * 폴더에서 온 파일을 넣는다. 이미 받은 파일은 건너뛰고, 받은 파일은 표시를 남긴다.
 * 저장하지 못한 파일(공간 부족 등)은 표시하지 않는다: 감시는 앱을 다시 켤 때 같은 파일을 또 알릴 수 있고
 * (더 이른 파일이 쓰는 중이라 기준 시각을 올리지 못한 때), 그때 다시 넣는다(D465).
 */
export async function importFolderFiles(
  deps: ScreensDeps,
  settings: SingleStore<FolderImportSettings>,
  files: readonly File[],
): Promise<FolderImportResult> {
  const seen = new Set((await settings.get()).seen);
  const keys: string[] = [];
  const result: FolderImportResult = {
    added: [],
    rejected: 0,
    tooLarge: 0,
    failed: 0,
    duplicate: 0,
  };
  for (const f of files) {
    const key = folderFileKey(f);
    if (seen.has(key)) {
      result.duplicate++;
      continue;
    }
    seen.add(key);
    const r = await addScreens(deps, [f], 'folder');
    if (!r.failed) keys.push(key);
    result.added.push(...r.added);
    result.rejected += r.rejected;
    result.tooLarge += r.tooLarge;
    result.failed += r.failed;
  }
  if (keys.length) {
    // 표시를 못 남겨도 사진을 넣은 결과(실패 포함)는 돌려준다
    await settings
      .update((s) => {
        const next = [...s.seen.filter((k) => !keys.includes(k)), ...keys];
        return { ...s, seen: next.slice(-SEEN_MAX) };
      })
      .catch((e) => log.warn('받은 파일 표시를 저장하지 못했습니다', (e as Error).message));
  }
  return result;
}

export interface AutoImportOptions {
  /** 플랫폼 폴더 감시(없으면 아무것도 하지 않는다: 웹·안드로이드) */
  watch: { start(onFiles: (files: File[]) => void): () => void } | undefined;
  settings: SingleStore<FolderImportSettings>;
  deps: () => ScreensDeps;
  onResult?(r: FolderImportResult): void;
}

/**
 * 설정이 켜져 있는 동안 폴더를 감시해 보관함에 넣는다. 받은 묶음은 차례로 처리한다(중복 판정이 겹치지 않게).
 * 돌려준 함수로 정리한다.
 */
export function startAutoImport(opts: AutoImportOptions): () => void {
  const { watch, settings } = opts;
  if (!watch) return () => {};
  let stop: (() => void) | null = null;
  let disposed = false;
  let queue: Promise<unknown> = Promise.resolve();

  const onFiles = (files: File[]) => {
    queue = queue
      .then(async () => {
        if (!stop) return; // 끈 뒤 늦게 온 묶음은 버린다
        const r = await importFolderFiles(opts.deps(), settings, files);
        opts.onResult?.(r);
      })
      .catch((e) => log.warn('폴더 사진을 넣지 못했습니다', (e as Error).message));
  };

  const sync = async () => {
    const { enabled } = await settings.get();
    if (disposed) return;
    if (enabled && !stop) stop = watch.start(onFiles);
    else if (!enabled && stop) {
      stop();
      stop = null;
    }
  };
  const safeSync = () => void sync().catch((e) => log.warn('폴더 감시 설정 읽기 실패', e));
  const unsubscribe = settings.subscribe(safeSync);
  safeSync();

  return () => {
    disposed = true;
    unsubscribe();
    stop?.();
    stop = null;
  };
}
