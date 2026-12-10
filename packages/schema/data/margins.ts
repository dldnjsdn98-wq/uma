import { z } from 'zod';
import { FileMeta, NumericId } from './common';

/** 각질: 1=도주 2=선행 3=선입 4=추입 */
export const RunningStyle = z.enum(['1', '2', '3', '4']);
export type RunningStyle = z.infer<typeof RunningStyle>;

export const MarginRow = z
  .object({
    skillId: NumericId,
    style: RunningStyle,
    /** 마신(바신) 단위 참고값. 합산 금지 */
    lengths: z.number(),
    basePointCost: z.number().int().nullable(),
    /** 하위 스킬 단계 → { id, pt } */
    lowerSkills: z.array(z.object({ step: z.number().int(), id: NumericId, pt: z.number().int() }).strict()),
  })
  .strict();
export type MarginRow = z.infer<typeof MarginRow>;

/** margins/{courseKey}.json: 코스 하나의 스킬 마신차(u-tools 기본 가정) */
export const MarginsFile = z
  .object({
    schemaVersion: z.literal(1),
    meta: FileMeta,
    courseKey: NumericId,
    scope: z.string(),
    assumptions: z.record(z.string(), z.unknown()),
    coverage: z.array(
      z.object({ style: RunningStyle, rows: z.number().int(), baseline: z.array(z.array(z.number())) }).strict(),
    ),
    items: z.array(MarginRow),
  })
  .strict();
export type MarginsFile = z.infer<typeof MarginsFile>;

/** margins/index.json */
export const MarginsIndex = z
  .object({
    schemaVersion: z.literal(1),
    meta: FileMeta,
    items: z.array(z.object({ courseKey: NumericId, file: z.string(), rows: z.number().int() }).strict()),
  })
  .strict();
export type MarginsIndex = z.infer<typeof MarginsIndex>;
