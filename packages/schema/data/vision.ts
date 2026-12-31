import { z } from 'zod';
import { NumericId } from './common';

/**
 * ORB 템플릿 메타(orb-{kind}.json). 실제 값은 같은 이름의 .bin에 들어 있다.
 * .bin 레이아웃(리틀 엔디언): 템플릿마다 연속으로
 *   points: Float32 × 2 × count (x, y)
 *   descriptors: Uint8 × 32 × count
 * offset은 템플릿 시작 바이트 위치.
 */
export const OrbTemplateMeta = z
  .object({
    id: NumericId,
    w: z.number().int(),
    h: z.number().int(),
    count: z.number().int(),
    offset: z.number().int(),
  })
  .strict();
export const OrbTemplateIndex = z
  .object({
    schemaVersion: z.literal(1),
    /** supports는 SSR만. low-supports는 SR·R(육성 시작 화면에서만 쓴다, D353) */
    kind: z.enum(['cards', 'supports', 'low-supports']),
    bin: z.string(),
    binBytes: z.number().int(),
    binSha256: z.string(),
    params: z
      .object({
        nfeatures: z.number().int(),
        edgeThreshold: z.number().int(),
        fastThreshold: z.number().int(),
        maxSide: z.number().int(),
        descriptorBytes: z.literal(32),
        engine: z.string(),
      })
      .strict(),
    items: z.array(OrbTemplateMeta),
  })
  .strict();
export type OrbTemplateIndex = z.infer<typeof OrbTemplateIndex>;
export type OrbTemplateKind = OrbTemplateIndex['kind'];
