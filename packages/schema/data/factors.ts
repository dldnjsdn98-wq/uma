import { z } from 'zod';
import { FileMeta, NumericId, dataFile } from './common';

export const FactorCategory = z.string();

/** 인자 분류 사전(factor-catalog.json): 히든·각성·유전자·시나리오 등 특수 분류 */
export const FactorCatalogEntry = z
  .object({
    name: z.string(),
    category: FactorCategory,
    evidence: z.string(),
    verified: z.boolean(),
    unconditional: z.boolean(),
  })
  .strict();
export const FactorCatalogFile = z
  .object({
    schemaVersion: z.literal(1),
    meta: FileMeta,
    items: z.array(FactorCatalogEntry),
    raceNames: z.array(z.string()),
    specialFactorCounts: z.record(z.string(), z.number().int()),
  })
  .strict();
export type FactorCatalogFile = z.infer<typeof FactorCatalogFile>;

/** 인자 도감(factor-details.json, 지연 로딩) */
export const FactorDetail = z
  .object({
    id: NumericId.nullable(),
    name: z.string(),
    nameJa: z.string().nullable(),
    category: FactorCategory,
    kind: z.string().nullable(),
    localized: z.boolean(),
    verified: z.boolean(),
    hintSkillIds: z.array(NumericId),
    rawType: z.number().int().nullable(),
    /** 인자 효과 분류(aptitude, stat 등)와 대상 */
    effectKind: z.string().nullable(),
    aptitude: z.string().nullable(),
    stat: z.string().nullable(),
    /** 연결 스킬(히든·각성 등) */
    skillId: NumericId.nullable(),
    hintSkillName: z.string().nullable(),
    unconditional: z.boolean(),
    /** 획득 조건 힌트(커뮤니티 조사) */
    conditionHint: z.string().nullable(),
    note: z.string().nullable(),
    evidence: z.string(),
    rawEffects: z.array(
      z
        .object({
          type: z.number().int(),
          value1: z.array(z.number()),
          value2: z.array(z.number()),
        })
        .strict(),
    ),
  })
  .strict();
export type FactorDetail = z.infer<typeof FactorDetail>;
export const FactorDetailsFile = dataFile(FactorDetail);
export type FactorDetailsFile = z.infer<typeof FactorDetailsFile>;
