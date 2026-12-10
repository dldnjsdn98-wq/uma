/**
 * 게임 화면 인식 설정·임시 보관(imports.live). 프레임·화면은 저장하지 않는다.
 * - threshold: 높은 일치도 자동 선택 기준(CAP-07)
 * - pendingFactors: 인자 평가(T12)가 아직 없을 때 반영한 인자 묶음. 기능이 붙으면 보낸다.
 */
import { z } from 'zod';
import { defineStore } from '@uma/storage';

const factorEntry = z.object({
  name: z.string().min(1).max(80),
  stars: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  colorCategory: z.enum(['blue', 'red', 'green', 'white']).optional(),
  raw: z.string().max(200).optional(),
  confidence: z.number().min(0).max(1).optional(),
});

export const liveSchema = z.object({
  threshold: z.number().min(0).max(1),
  pendingFactors: z
    .array(
      z.object({
        id: z.string(),
        createdAt: z.string(),
        factors: z.array(factorEntry).max(200),
      }),
    )
    .max(50),
});
export type LiveSettings = z.infer<typeof liveSchema>;

export const liveStore = defineStore<LiveSettings>({
  name: 'imports.live',
  version: 1,
  schema: liveSchema,
  defaults: () => ({ threshold: 0.5, pendingFactors: [] }),
});
