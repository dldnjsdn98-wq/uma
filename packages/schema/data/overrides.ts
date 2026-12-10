import { z } from 'zod';
import { IsoDate } from './common';

/**
 * 한국판 오버라이드(DOM-08): 일본판에서 가져온 값을 한국판 값으로 덮어쓴다.
 * tools/build-data/overrides/*.json 에 두고 빌드 때 적용한다.
 */
export const KrOverride = z
  .object({
    target: z.enum(['card', 'support', 'skill', 'competition']),
    id: z.string(),
    /** 덮어쓸 필드(점 경로, 예: "dates.krDate", "name") → 값 */
    set: z.record(z.string(), z.unknown()),
    reason: z.string(),
    source: z.string().optional(),
    checkedAt: IsoDate.optional(),
  })
  .strict();
export type KrOverride = z.infer<typeof KrOverride>;
export const KrOverridesFile = z
  .object({ schemaVersion: z.literal(1), items: z.array(KrOverride) })
  .strict();
export type KrOverridesFile = z.infer<typeof KrOverridesFile>;
