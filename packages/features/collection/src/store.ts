import { z } from 'zod';
import { defineStore } from '@uma/storage';

/**
 * 보유 목록(02 문서 4.1). R·SR 서포트는 저장하지 않는다(항상 보유·풀돌 가정, DOM-07).
 *  v1: { ownedCards: 카드 id[], ownedSupports: { id, limitBreak: 0~4 | null }[] (SSR만) }
 */
const limitBreakSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.null(),
]);

export const ownershipSchema = z.object({
  ownedCards: z.array(z.string()),
  ownedSupports: z.array(z.object({ id: z.string(), limitBreak: limitBreakSchema })),
});
export type OwnershipState = z.infer<typeof ownershipSchema>;

export const ownershipStore = defineStore<OwnershipState>({
  name: 'collection',
  version: 1,
  schema: ownershipSchema,
  defaults: () => ({ ownedCards: [], ownedSupports: [] }),
});
