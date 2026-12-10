import { z } from 'zod';
import { FileMeta, IsoDate } from './common';

/** 공략 매니페스트(guides/manifest.json). 공략 본문은 guides/{eventId}/{file}에 둔다. */
export const GuideEntry = z
  .object({
    /** 'cm39/campaign' 같은 고유 키 */
    key: z.string(),
    eventId: z.string(),
    /** campaign = 대회 공략(주자·그룹·인자작 서포트·본육성 프리셋), revision = 특정 글 기반 덱 오버레이 */
    kind: z.enum(['campaign', 'revision']),
    title: z.string(),
    /** guides/ 기준 상대 경로 */
    file: z.string(),
    checkedAt: IsoDate.nullable(),
    sources: z.array(z.string()),
  })
  .strict();
export type GuideEntry = z.infer<typeof GuideEntry>;
export const GuidesManifest = z
  .object({ schemaVersion: z.literal(1), meta: FileMeta, items: z.array(GuideEntry) })
  .strict();
export type GuidesManifest = z.infer<typeof GuidesManifest>;

/**
 * 공략 본문은 공략마다 구조가 다르다(T08에서 일반화). 여기서는 공통 머리만 검증하고
 * 본문(body)은 원본 구조를 보존한다.
 */
export const GuideFile = z
  .object({
    schemaVersion: z.literal(1),
    key: z.string(),
    eventId: z.string(),
    kind: z.enum(['campaign', 'revision']),
    body: z.record(z.string(), z.unknown()),
  })
  .strict();
export type GuideFile = z.infer<typeof GuideFile>;
