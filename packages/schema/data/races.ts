import { z } from 'zod';
import { FileMeta, NumericId } from './common';

/** 레이스 등급 */
export const RaceGrade = z.enum(['G1', 'G2', 'G3', 'OP', 'Pre-OP']);
export type RaceGrade = z.infer<typeof RaceGrade>;

/** 육성 일정의 한 칸: year 1=주니어, 2=클래식, 3=시니어 / half 1=전반, 2=후반 */
export const RaceSlot = z
  .object({
    year: z.number().int().min(1).max(3),
    month: z.number().int().min(1).max(12),
    half: z.number().int().min(1).max(2),
  })
  .strict();
export type RaceSlot = z.infer<typeof RaceSlot>;

/** races.json 항목(T06 목표 레이스 고르기). 코스 형상은 courses/{courseKey}.json */
export const Race = z
  .object({
    id: NumericId,
    nameKo: z.string().min(1),
    nameJa: z.string().min(1),
    /** 다른 한국어 표기. 이름으로 찾을 때만 쓴다(화면에는 nameKo). 다른 레이스의 이름과 같을 수 있어 턴과 함께 본다 */
    aliases: z.array(z.string().min(1)).min(1).optional(),
    grade: RaceGrade,
    trackId: NumericId,
    courseKey: NumericId,
    terrain: z.enum(['turf', 'dirt']),
    /** 미터 */
    distance: z.number().int().positive(),
    direction: z.enum(['right', 'left', 'straight']),
    /** 육성 일정에 나오는 칸. 비어 있으면 일정 밖 변형(구판·시나리오·스토리용) */
    schedule: z.array(RaceSlot),
    /** 출전에 필요한 팬 수. 육성 일정에 나오는 레이스에만 있다(해가 달라도 같다) */
    fansNeeded: z.number().int().nonnegative().optional(),
    /** 1착의 팬 수(보너스 전). 한국판 팬 표에 없으면 비운다 */
    fansFirst: z.number().int().positive().optional(),
  })
  .strict();
export type Race = z.infer<typeof Race>;

export const RacesFile = z
  .object({ schemaVersion: z.literal(1), meta: FileMeta, items: z.array(Race) })
  .strict()
  .superRefine((file, ctx) => {
    const seen = new Set<string>();
    file.items.forEach((r, i) => {
      if (seen.has(r.id))
        ctx.addIssue({ code: 'custom', path: ['items', i, 'id'], message: `중복 id ${r.id}` });
      seen.add(r.id);
    });
  });
export type RacesFile = z.infer<typeof RacesFile>;
