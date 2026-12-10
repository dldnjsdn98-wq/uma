import { z } from 'zod';
import { defineStore } from '@uma/storage';

/**
 * 샘플 store. 형식을 한 번 바꾼 상황(v1 → v2)을 보여 준다.
 *  v1: { text }
 *  v2: { text, count, updatedAt }  ← 지금
 */
export const memoV1Schema = z.object({ text: z.string() });

export const memoSchema = z.object({
  text: z.string().max(500),
  count: z.number().int().min(0),
  updatedAt: z.string().nullable(),
});
export type Memo = z.infer<typeof memoSchema>;

export const memoStore = defineStore<Memo>({
  name: '_example.memo',
  version: 2,
  schema: memoSchema,
  defaults: () => ({ text: '', count: 0, updatedAt: null }),
  migrations: {
    2: (prev) => {
      const v1 = memoV1Schema.parse(prev);
      return { text: v1.text, count: 0, updatedAt: null } satisfies Memo;
    },
  },
});
