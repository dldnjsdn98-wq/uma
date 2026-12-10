import { z } from 'zod';
import { FileMeta, IsoDate } from './common';

/**
 * 한·일 격차 모델(kr-jp-offset.json, DOM-08).
 * anchors: 확정된 (일본 날짜, 한국 날짜) 쌍을 시간순으로 정리한 기준점.
 * 일본 날짜 jp에 대한 한국 예상일:
 *  - 첫 기준점 이전: 첫 기준점의 격차(일수)를 그대로 적용
 *  - 기준점 사이: 두 기준점 사이를 선형 보간
 *  - 마지막 기준점 이후: 마지막 기준점 + (jp - 마지막 jp) × extrapolation.krDaysPerJpDay
 * 사용자는 anchors를 추가하거나 덮어써서 보정한다(같은 jpDate면 사용자 값 우선).
 */
export const KrJpAnchor = z
  .object({
    jpDate: IsoDate,
    krDate: IsoDate,
    /** 격차(일) = krDate - jpDate */
    offsetDays: z.number().int(),
    /** 이 기준점을 만든 근거 쌍 개수(사용자 보정은 0) */
    support: z.number().int().min(0),
    label: z.string().optional(),
  })
  .strict();
export type KrJpAnchor = z.infer<typeof KrJpAnchor>;

export const KrJpOffsetModel = z
  .object({
    schemaVersion: z.literal(1),
    meta: FileMeta,
    method: z.string(),
    anchors: z.array(KrJpAnchor).min(1),
    extrapolation: z
      .object({
        /** 마지막 기준점 이후 일본 1일당 한국 일수(1 = 격차 고정, 1보다 작으면 따라잡는 중) */
        krDaysPerJpDay: z.number().positive(),
        /** 계산에 쓴 최근 구간 */
        fittedFrom: IsoDate,
        fittedTo: IsoDate,
      })
      .strict(),
  })
  .strict();
export type KrJpOffsetModel = z.infer<typeof KrJpOffsetModel>;
