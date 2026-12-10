import { z } from 'zod';
import { NumericId, dataFile } from './common';

/** 상성 그룹: 같은 그룹에 속한 캐릭터 쌍(또는 3인)마다 point를 더한다. */
export const AffinityGroup = z
  .object({
    id: NumericId,
    point: z.number().int(),
    members: z.array(NumericId),
  })
  .strict();
export type AffinityGroup = z.infer<typeof AffinityGroup>;
export const AffinityFile = dataFile(AffinityGroup);
export type AffinityFile = z.infer<typeof AffinityFile>;
