import { z } from 'zod';
import { IsoDate, NumericId, ServerDates, dataFile } from './common';

export const BanPolicy = z
  .object({
    name: z.string(),
    source: z.string().nullable(),
    checkedAt: IsoDate.nullable(),
    /** 계승(하위) 스킬만 금지되는 고유 스킬명 */
    inheritedOnly: z.array(z.string()),
    /** 본체 고유·진화 스킬은 금지 대상에서 제외 */
    exemptOriginalUniqueAndEvolution: z.boolean(),
    notice: z.string().nullable(),
    /**
     * 디버프 금지 정책인지(true면 이름 목록에 없는 디버프 스킬도 금지). 데이터 빌드가 채운다.
     * 없으면 정책 이름으로 판단한다(`banPolicyForbidsDebuff`). (T05, 계약 변경: 추가)
     */
    forbidsDebuff: z.boolean().optional(),
  })
  .strict();
export type BanPolicy = z.infer<typeof BanPolicy>;

/** 대회(챔피언스 미팅·리그 오브 히어로스 등). 날짜는 한국 서버 기준(DOM-08). */
export const Competition = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    kind: z.enum(['cm', 'loh', 'other']),
    name: z.string(),
    /** confirmed = 한국 공지 확인, estimated = 일본 이력·격차 모델 기반 예상 */
    status: z.enum(['confirmed', 'estimated']),
    /** 시작일 기준 서버 날짜 */
    dates: ServerDates,
    /** 한국 서버 종료일(확정·예상) */
    endKr: IsoDate.nullable(),
    courseKey: NumericId,
    trackId: NumericId,
    trackName: z.string(),
    distance: z.number().int(),
    /** 1=잔디, 2=더트 */
    ground: z.number().int(),
    /** 1=우, 2=좌 */
    turn: z.number().int(),
    season: z.number().int().nullable(),
    weather: z.number().int().nullable(),
    /** 마장 상태(1=양 … 4=불량). 무작위·미확인 null */
    condition: z.number().int().nullable(),
    /** 금지 스킬(한국어 이름) */
    banned: z.array(z.string()),
    banPolicy: BanPolicy.nullable(),
    /** 각질(1~4) → 추천 스킬명 */
    recommendedByStyle: z.record(z.string(), z.array(z.string())),
    note: z.string().nullable(),
    guideNote: z.string().nullable(),
    source: z.string().nullable(),
    guideUrl: z.string().nullable(),
  })
  .strict();
export type Competition = z.infer<typeof Competition>;
export const CompetitionsFile = dataFile(Competition);
export type CompetitionsFile = z.infer<typeof CompetitionsFile>;
