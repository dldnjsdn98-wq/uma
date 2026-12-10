import { z } from 'zod';
import { NumericId, dataFile } from './common';

export const PerformanceMetricKey = z.enum([
  'skillPt',
  'hintLevel',
  'hintRate',
  'race',
  'training',
  'friendship',
  'motivation',
  'specialty',
  'bond',
  'initialPt',
]);
export type PerformanceMetricKey = z.infer<typeof PerformanceMetricKey>;

/**
 * 추천용 슬림본(support-performance.json).
 * levels[i]: 돌파 i(0~4)의 레벨 상한 — 모든 등급이 5개(limit-break.json). R·SR은 계산 때 풀돌(levels[4]) 가정.
 * values[metric][i]: levels[i]에서의 값. null = 자료 없음.
 */
export const SupportPerformanceSlim = z
  .object({
    id: NumericId,
    rarity: z.number().int().min(1).max(3),
    maxLevel: z.number().int(),
    levels: z.array(z.number().int()),
    values: z.record(PerformanceMetricKey, z.array(z.number().nullable())),
  })
  .strict();
export type SupportPerformanceSlim = z.infer<typeof SupportPerformanceSlim>;
export const SupportPerformanceFile = dataFile(SupportPerformanceSlim);
export type SupportPerformanceFile = z.infer<typeof SupportPerformanceFile>;

export const UniqueEffect = z
  .object({
    conditionText: z.string().nullable(),
    type: z.number().int(),
    text: z.string(),
    /** 수치가 없는 특수 효과는 null */
    value: z.number().nullable(),
  })
  .strict();

/** 비교 화면용 상세본(support-performance-detail.json) */
export const SupportPerformanceDetail = z
  .object({
    id: NumericId,
    rarity: z.number().int().min(1).max(3),
    maxLevel: z.number().int(),
    /** metric → Lv1부터 maxLevel까지 값. 효과 없음은 0, 자료 없음 null */
    effects: z.record(
      PerformanceMetricKey,
      z
        .object({
          status: z.string(),
          activeLevel: z.number().int().nullable(),
          values: z.array(z.number().nullable()),
        })
        .strict(),
    ),
    unique: z
      .object({
        description: z.string(),
        effects: z.array(UniqueEffect),
      })
      .strict()
      .nullable(),
    eventPt: z.array(z.unknown()),
    source: z.string().nullable(),
  })
  .strict();
export type SupportPerformanceDetail = z.infer<typeof SupportPerformanceDetail>;
export const SupportPerformanceDetailFile = dataFile(SupportPerformanceDetail);
export type SupportPerformanceDetailFile = z.infer<typeof SupportPerformanceDetailFile>;

export const PerformanceMetric = z
  .object({
    key: PerformanceMetricKey,
    type: z.number().int(),
    label: z.string(),
    unit: z.string(),
  })
  .strict();
