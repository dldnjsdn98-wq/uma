/**
 * 육성 도우미 저장(TRN-06). 프레임·화면은 저장하지 않는다. 세션마다 기록(이벤트 소싱 log)과 목록 표시용 요약만 둔다.
 * - training.sessions(keyed): { id, createdAt, updatedAt, log, summary }
 * - training.settings(single): 지금 보는 세션, 오버레이 클릭 통과
 */
import { z } from 'zod';
import { defineStore } from '@uma/storage';
import type { TrainingEntry } from '@uma/domain/training';

/** 기록 하나(형식 검사는 느슨하게: 순번·key·시각·종류만 확인하고 나머지는 상태 계산이 다룬다) */
const entrySchema = z
  .object({
    seq: z.number().int().nonnegative(),
    key: z.string().min(1).max(200),
    at: z.number(),
    kind: z.string().min(1).max(40),
  })
  .passthrough();

const nullableId = z.string().max(40).nullable();

export const summarySchema = z.object({
  trainee: nullableId,
  supports: z.array(nullableId).max(6),
  lastTurn: z.number().int().nullable(),
  stats: z.array(z.number().nullable()).max(5),
  hints: z.number().int().nonnegative(),
  ended: z.boolean(),
});
export type SessionSummary = z.infer<typeof summarySchema>;

export const sessionSchema = z.object({
  id: z.string().min(1).max(60),
  createdAt: z.string(),
  updatedAt: z.string(),
  log: z.array(entrySchema).max(20_000),
  summary: summarySchema,
});
export interface TrainingSessionRecord extends Omit<z.infer<typeof sessionSchema>, 'log'> {
  log: TrainingEntry[];
}

export const sessionsStore = defineStore<TrainingSessionRecord>({
  name: 'training.sessions',
  kind: 'keyed',
  version: 1,
  schema: sessionSchema as unknown as z.ZodType<TrainingSessionRecord>,
});

export const settingsSchema = z.object({
  activeId: z.string().nullable(),
  clickThrough: z.boolean(),
});
export type TrainingSettings = z.infer<typeof settingsSchema>;

export const settingsStore = defineStore<TrainingSettings>({
  name: 'training.settings',
  version: 1,
  schema: settingsSchema,
  defaults: () => ({ activeId: null, clickThrough: false }),
});
