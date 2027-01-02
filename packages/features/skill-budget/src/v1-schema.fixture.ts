/** 시험용: B19 앞 버전이 쓰던 `skill-budget.state` v1의 형식. 모르는 칸은 읽을 때 버려진다 */
import { z } from 'zod';

const Pt = z.number().int().min(0).max(20000);
export const V1_STATE = z.object({
  points: Pt,
  discount: z.union([z.literal(0), z.literal(4), z.literal(10)]),
  balance: z.boolean(),
  rows: z
    .array(
      z.object({
        key: z.string().min(1).max(64),
        skillId: z.string().regex(/^\d+$/).nullable(),
        name: z.string().max(80),
        options: z.array(z.string().regex(/^\d+$/)).max(20),
        hintLv: z.number().int().min(0).max(5).nullable(),
        cost: Pt.nullable(),
        screenCost: Pt.nullable(),
        reviewed: z.boolean(),
        owned: z.boolean(),
        required: z.boolean(),
        requiredByUser: z.boolean().optional(),
        source: z.enum(['photo', 'text', 'manual', 'training']),
        raw: z.string().max(400),
      }),
    )
    .max(2000),
});
export type V1State = z.infer<typeof V1_STATE>;
