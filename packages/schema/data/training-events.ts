import { z } from 'zod';
import { FileMeta, NumericId } from './common';

/**
 * 육성 이벤트(TRN-04) — 신규 수집 대상. 아직 수집 데이터 없음(지시서 "신규 데이터 조사" 참고).
 * events/support/{supportId}.json, events/chara/{cardId}.json
 */
export const TrainingEventChoice = z
  .object({
    /** 선택지 문구(한국어) */
    label: z.string(),
    /** 결과 요약(스탯·체력·의욕 등, 한국어) */
    outcome: z.string(),
    /** 힌트·획득 스킬 */
    skillHints: z.array(
      z.object({ skillId: NumericId, level: z.number().int().nullable() }).strict(),
    ),
  })
  .strict();
export const TrainingEvent = z
  .object({
    /** 원본 이벤트 id(없으면 소유자 id + 순번) */
    id: z.string(),
    /** 한국어 제목(화면 인식 대조용) */
    title: z.string(),
    titleJa: z.string().nullable(),
    choices: z.array(TrainingEventChoice),
    /** 연속 이벤트 단계(없으면 null) */
    chainStep: z.number().int().nullable(),
  })
  .strict();
export type TrainingEvent = z.infer<typeof TrainingEvent>;
export const TrainingEventsFile = z
  .object({
    schemaVersion: z.literal(1),
    meta: FileMeta,
    owner: z.object({ kind: z.enum(['support', 'chara']), id: NumericId }).strict(),
    items: z.array(TrainingEvent),
  })
  .strict();
export type TrainingEventsFile = z.infer<typeof TrainingEventsFile>;
