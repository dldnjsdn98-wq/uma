/** 데스크톱 주기 자동 백업(T02). 백업 폴더에 ZIP을 쓰고 오래된 자동 백업을 지운다. */
import { createLogger } from '@uma/core';
import type { BackupSlice } from '@uma/schema';
import type { PlatformBackupFolder } from '@uma/platform';
import { exportBackup } from '@uma/storage';
import type { BackupSettings } from './backup-store.ts';

const log = createLogger('auto-backup');

const AUTO_PREFIX = '인자공방-자동백업';
const DAY = 24 * 60 * 60 * 1000;

/** 자동 백업할 때인지 */
export function isAutoBackupDue(s: BackupSettings, now: Date): boolean {
  if (!s.auto) return false;
  if (!s.lastAutoAt) return true;
  const last = Date.parse(s.lastAutoAt);
  return Number.isNaN(last) || now.getTime() - last >= s.intervalDays * DAY - 60_000;
}

/** 지울 자동 백업 파일(최신 keep개를 남김). 직접 만든 다른 ZIP은 건드리지 않는다. */
export function filesToPrune(
  files: readonly { name: string; modifiedAt: number }[],
  keep: number,
): string[] {
  return files
    .filter((f) => f.name.startsWith(`${AUTO_PREFIX}-`))
    .sort((a, b) => b.modifiedAt - a.modifiedAt || b.name.localeCompare(a.name))
    .slice(keep)
    .map((f) => f.name);
}

let last: Promise<unknown> = Promise.resolve();

/**
 * 지금 자동 백업을 한 번 한다. 쓴 파일 이름을 돌려준다.
 * [지금 백업]과 주기 백업이 겹치면 부른 순서대로 하나씩 돈다(D427).
 */
export function runAutoBackup(
  folder: PlatformBackupFolder,
  slices: readonly BackupSlice[],
  keep: number,
  now = new Date(),
): Promise<string> {
  const run = last.then(() => backupOnce(folder, slices, keep, now));
  last = run.catch(() => undefined);
  return run;
}

async function backupOnce(
  folder: PlatformBackupFolder,
  slices: readonly BackupSlice[],
  keep: number,
  now: Date,
): Promise<string> {
  const { blob, fileName } = await exportBackup(slices, { now, fileNamePrefix: AUTO_PREFIX });
  await folder.write(fileName, blob);
  for (const name of filesToPrune(await folder.list(), keep)) {
    await folder.remove(name).catch((e) => log.warn('오래된 자동 백업을 지우지 못함', name, e));
  }
  return fileName;
}

/**
 * 앱이 켜져 있는 동안 1시간마다 확인해 때가 되면 자동 백업한다. 해제 함수를 돌려준다.
 * 설정 읽기·쓰기와 slice 목록은 주입받는다(셸 setup에서 연결).
 */
export function startAutoBackupScheduler(deps: {
  folder: PlatformBackupFolder;
  slices: () => readonly BackupSlice[];
  getSettings: () => Promise<BackupSettings>;
  markDone: (at: string) => Promise<void>;
  firstDelayMs?: number;
  intervalMs?: number;
}): () => void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const s = await deps.getSettings();
      const now = new Date();
      if (!isAutoBackupDue(s, now)) return;
      await runAutoBackup(deps.folder, deps.slices(), s.keep, now);
      await deps.markDone(now.toISOString());
    } catch (e) {
      // 폴더 미설정 등: 다음 확인 때 다시 시도한다
      log.warn('자동 백업 실패', e);
    } finally {
      running = false;
    }
  };
  // 기능이 모두 시작된 뒤(slice 목록이 찬 뒤)에 처음 확인한다
  const first = setTimeout(() => void tick(), deps.firstDelayMs ?? 60_000);
  const timer = setInterval(() => void tick(), deps.intervalMs ?? 60 * 60_000);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
