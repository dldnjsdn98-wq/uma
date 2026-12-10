import { z } from 'zod';
import { FileMeta } from './common';

/**
 * 서포트 돌파 단계별 레벨 상한(limit-break.json). T02·T07이 그대로 쓴다.
 * levels[i] = 돌파 i(0~4)의 레벨 상한. levels[4] = 풀돌(최대 레벨).
 */
export const LimitBreakRow = z
  .object({
    /** 1=R, 2=SR, 3=SSR */
    rarity: z.number().int().min(1).max(3),
    label: z.enum(['R', 'SR', 'SSR']),
    levels: z.array(z.number().int().positive()).length(5),
  })
  .strict();
export type LimitBreakRow = z.infer<typeof LimitBreakRow>;

const LABELS = ['R', 'SR', 'SSR'] as const;

export const LimitBreakFile = z
  .object({ schemaVersion: z.literal(1), meta: FileMeta, items: z.array(LimitBreakRow).length(3) })
  .strict()
  .superRefine((file, ctx) => {
    const rarities = file.items.map((r) => r.rarity).sort();
    if (rarities.join() !== '1,2,3')
      ctx.addIssue({
        code: 'custom',
        path: ['items'],
        message: '등급 1·2·3이 한 번씩 있어야 합니다',
      });
    file.items.forEach((r, i) => {
      if (r.label !== LABELS[r.rarity - 1])
        ctx.addIssue({
          code: 'custom',
          path: ['items', i, 'label'],
          message: `등급 ${r.rarity}의 이름은 ${LABELS[r.rarity - 1]}`,
        });
      if (r.levels.some((v, j) => j > 0 && v <= r.levels[j - 1]!))
        ctx.addIssue({
          code: 'custom',
          path: ['items', i, 'levels'],
          message: '레벨 상한은 돌파마다 커져야 합니다',
        });
    });
  });
export type LimitBreakFile = z.infer<typeof LimitBreakFile>;
