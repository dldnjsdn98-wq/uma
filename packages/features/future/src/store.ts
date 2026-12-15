import { z } from 'zod';
import { defineStore } from '@uma/storage';
import { IsoDate, Resources } from '@uma/schema/data';
import { legacyPurchases } from '@uma/domain/income';

/**
 * 미래시 store(02 문서 4.1).
 *  future.plan       현재 보유·랭크·패키지 구매 일정, 픽업별 사용 계획, 보기 설정
 *                    v1: 전역 구매 여부(pass·purchases{…}) → v2: 구매 일정 목록(purchases[])
 *  future.overrides  수입원·픽업 사용자 추가·숨김(FUT-02 사용자 오버라이드)
 */
export const BannerPlanSchema = z.object({
  pool: z.enum(['chara', 'support', 'both']),
  pull: z.boolean(),
  useCharTickets: z.number().int().min(0),
  useSupportTickets: z.number().int().min(0),
  extraJewels: z.number().int().min(0),
  useStones: z.number().int().min(0),
  jewelsOverride: z.number().int().min(0).nullable(),
  targetLimitBreak: z.number().int().min(0).max(4),
  /** 보유 돌파 직접 입력(없으면 보유 목록에서 읽음). 선택 필드라 v1 저장값도 그대로 읽힌다 */
  ownedLimitBreak: z.number().int().min(0).max(4).nullable().optional(),
});

/** 패키지 구매 일정 한 줄(@uma/domain/income PurchaseEntry) */
export const PurchaseEntrySchema = z.object({
  id: z.string().min(1).max(80),
  packageId: z.string().regex(/^[a-z0-9-]+$/),
  /** 시작일(포함). null이면 처음부터 */
  from: IsoDate.nullable(),
  /** 끝일(포함). null이면 계속 */
  to: IsoDate.nullable(),
  /** 기간형 상품(데일리 쥬얼팩)을 산 횟수. null이면 기간 안에서 계속 */
  count: z.number().int().min(1).max(99).nullable(),
});
export type PurchaseEntryValue = z.infer<typeof PurchaseEntrySchema>;

const PlanCommon = {
  /** 기준일. null이면 오늘(KST) */
  base: IsoDate.nullable(),
  holdings: Resources,
  ranks: z.object({ cm: z.string(), loh: z.string(), teamRace: z.string(), circle: z.string() }),
  monthlyShop: z.object({
    charTickets: z.number().int().min(0),
    supportTickets: z.number().int().min(0),
  }),
  /** simple: 시트 고정 기대값, calc: 가챠 계산(천장 포함) 기대값 */
  expectedMode: z.enum(['simple', 'calc']),
  simpleExpected: z.object({ chara: z.number().int().min(0), support: z.number().int().min(0) }),
  plans: z.record(z.string(), BannerPlanSchema),
  /** 계획 끝(요약·그래프 범위). null이면 기준일부터 1년 */
  horizon: IsoDate.nullable(),
};

/** v1(병합된 PR #9~#21): 전역 구매 여부 */
export const FuturePlanV1Schema = z.object({
  ...PlanCommon,
  pass: z.enum(['premium', 'normal']),
  purchases: z.object({
    dailyPack: z.boolean(),
    dailyPackDate: IsoDate.nullable(),
    selectTicket: z.boolean(),
    heukwoo: z.boolean(),
    medalShop: z.boolean(),
  }),
});
export type FuturePlanV1 = z.infer<typeof FuturePlanV1Schema>;

export const FuturePlanSchema = z.object({
  ...PlanCommon,
  /** 패키지 구매 일정(여러 줄) */
  purchases: z.array(PurchaseEntrySchema).max(100),
});
export type FuturePlan = z.infer<typeof FuturePlanSchema>;

/** v1 → v2: 켜 둔 구매 여부마다 '끝 없는 일정' 한 줄(쥬얼팩은 구매일부터) */
export function migratePlanV1(prev: unknown): FuturePlan {
  const v1 = FuturePlanV1Schema.parse(prev);
  const { pass, purchases, ...rest } = v1;
  return { ...rest, purchases: legacyPurchases({ pass, purchases }) };
}

export const DEFAULT_PLAN: FuturePlan = {
  base: null,
  holdings: { jewels: 0, charTickets: 0, supportTickets: 0, shards: 0 },
  ranks: { cm: '【그레이드】 A결 3위', loh: '【플레티넘 3】', teamRace: 'CLASS 5', circle: 'A+' },
  purchases: [],
  monthlyShop: { charTickets: 0, supportTickets: 0 },
  expectedMode: 'simple',
  simpleExpected: { chara: 19500, support: 45000 },
  plans: {},
  horizon: null,
};

export const futurePlanStore = defineStore<FuturePlan>({
  name: 'future.plan',
  version: 2,
  schema: FuturePlanSchema,
  defaults: () => structuredClone(DEFAULT_PLAN),
  migrations: { 2: migratePlanV1 },
});

export const OverrideSchema = z.discriminatedUnion('kind', [
  /** 데이터 항목 숨김(수입원·픽업·이벤트 id) */
  z.object({ id: z.string(), kind: z.literal('hide'), target: z.string() }),
  /** 사용자 수입 항목 추가 */
  z.object({
    id: z.string(),
    kind: z.literal('income'),
    name: z.string().min(1).max(80),
    date: IsoDate,
    reward: Resources,
  }),
  /** 사용자 픽업 추가 */
  z.object({
    id: z.string(),
    kind: z.literal('banner'),
    name: z.string().min(1).max(80),
    start: IsoDate,
    end: IsoDate.nullable(),
    bannerKind: z.enum(['chara', 'support', 'both']),
    freePulls: z.number().int().min(0),
    /** 메모(FUT-03). 나중에 더한 선택 필드라 v1 그대로 읽힌다 */
    note: z.string().max(200).optional(),
  }),
  /** 데이터 수입 항목 고치기(FUT-02): 날짜·보상만. 나중에 더한 종류라 v1 그대로 읽힌다 */
  z.object({
    id: z.string(),
    kind: z.literal('editIncome'),
    target: z.string(),
    date: IsoDate.optional(),
    reward: Resources.optional(),
  }),
  /** 데이터 픽업 고치기(FUT-03): 기간·무료 연차·메모 */
  z.object({
    id: z.string(),
    kind: z.literal('editBanner'),
    target: z.string(),
    start: IsoDate.optional(),
    end: IsoDate.nullable().optional(),
    freePulls: z.number().int().min(0).optional(),
    note: z.string().max(200).optional(),
  }),
]);
export type FutureOverride = z.infer<typeof OverrideSchema>;

export const futureOverridesStore = defineStore<FutureOverride>({
  name: 'future.overrides',
  kind: 'keyed',
  version: 1,
  schema: OverrideSchema,
});
