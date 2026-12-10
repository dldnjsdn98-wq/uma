import { z } from 'zod';
import { defineStore } from '@uma/storage';

/**
 * 자동 백업 설정(store: shell.backup, T02). 기기마다 다른 값이라 백업에는 넣지 않는다.
 * 폴더 위치는 데스크톱 폴더 설정(T17)이 가진다.
 */
export const backupSettingsSchema = z.object({
  auto: z.boolean(),
  intervalDays: z.union([z.literal(1), z.literal(7)]),
  /** 남길 자동 백업 파일 수 */
  keep: z.number().int().min(1).max(100),
  /** 마지막 자동 백업 시각(ISO) */
  lastAutoAt: z.string().nullable(),
});
export type BackupSettings = z.infer<typeof backupSettingsSchema>;

export const backupSettingsStore = defineStore<BackupSettings>({
  name: 'shell.backup',
  version: 1,
  schema: backupSettingsSchema,
  defaults: () => ({ auto: false, intervalDays: 1, keep: 10, lastAutoAt: null }),
});
