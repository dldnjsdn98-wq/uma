import { z } from 'zod';
import { NumericId } from './common';

/** packages/data/generated/manifest.json: 산출물 목록과 해시(결정적 출력 확인용) */
export const DataManifest = z
  .object({
    schemaVersion: z.literal(1),
    /** 산출물 내용 해시들의 해시. 같은 입력이면 같은 값 */
    contentHash: z.string(),
    files: z.array(
      z
        .object({
          path: z.string(),
          bytes: z.number().int(),
          sha256: z.string(),
          items: z.number().int().nullable(),
        })
        .strict(),
    ),
  })
  .strict();
export type DataManifest = z.infer<typeof DataManifest>;

/** packages/assets/manifest.json: 이미지 변환 결과 */
export const AssetsManifest = z
  .object({
    schemaVersion: z.literal(1),
    settings: z
      .object({
        format: z.literal('webp'),
        quality: z.number().int(),
        thumbQuality: z.number().int(),
        /** 썸네일 단계 → 가로 px(표시 크기 32/48/72/112의 2배 해상도) */
        thumbs: z.record(z.string(), z.number().int()),
        encoder: z.string(),
      })
      .strict(),
    items: z.array(
      z
        .object({
          kind: z.enum(['cards', 'supports']),
          id: NumericId,
          w: z.number().int(),
          h: z.number().int(),
          srcBytes: z.number().int(),
          bytes: z.number().int(),
          /** 썸네일 단계 → 바이트 */
          thumbs: z.record(z.string(), z.number().int()),
        })
        .strict(),
    ),
  })
  .strict();
export type AssetsManifest = z.infer<typeof AssetsManifest>;
