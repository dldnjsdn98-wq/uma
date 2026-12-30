import { z } from 'zod';

/** 모든 id는 숫자로 된 문자열로 통일한다(카드 6자리, 서포트 5자리, 캐릭터 4자리, 스킬 등). */
export const NumericId = z.string().regex(/^\d+$/, '숫자 문자열 id');
export type NumericId = z.infer<typeof NumericId>;

/** YYYY-MM-DD (KST 또는 JST 기준 달력 날짜). */
export const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');
export type IsoDate = z.infer<typeof IsoDate>;

/**
 * 서버 기준 날짜(DOM-08).
 * - krDate: 한국 서버 확정일(KST). 확정되면 krEstimated는 null.
 * - krEstimated: 한국 미확정 항목의 예상일. 빌드 시점에 격차 모델(kr-jp-offset)로 계산한 값.
 *   런타임에서는 사용자 보정 모델로 다시 계산할 수 있다(resolveKrDate).
 * - jpDate: 일본 서버 날짜(JST). 미래 예측의 입력.
 * - krUnreleased: 예상일이 지났지만 한국 미출시로 확인한 항목. krDate·krEstimated는 null이고, jpDate로 다시 예상하지 않는다.
 */
export const ServerDates = z
  .object({
    krDate: IsoDate.nullable(),
    krEstimated: IsoDate.nullable(),
    jpDate: IsoDate.nullable(),
    krUnreleased: z.literal(true).optional(),
  })
  .strict();
export type ServerDates = z.infer<typeof ServerDates>;

export const SourceRef = z
  .object({
    /** 사람이 읽는 출처 이름 */
    name: z.string(),
    url: z.string().optional(),
    /** 원본 수집·확인 날짜 */
    checkedAt: IsoDate.optional(),
    note: z.string().optional(),
  })
  .strict();
export type SourceRef = z.infer<typeof SourceRef>;

export const FileMeta = z
  .object({
    sources: z.array(SourceRef),
    notes: z.array(z.string()).optional(),
  })
  .strict();
export type FileMeta = z.infer<typeof FileMeta>;

/** 생성 파일 공통 래퍼: { schemaVersion, meta, items } */
export function dataFile<T extends z.ZodTypeAny>(item: T) {
  return z
    .object({
      schemaVersion: z.literal(1),
      meta: FileMeta,
      items: z.array(item),
    })
    .strict();
}

export const Aptitude = z.number().int().min(1).max(8);
