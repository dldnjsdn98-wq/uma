import { z } from 'zod';
import { defineStore } from '@uma/storage';
import { IsoDate, Resources } from '@uma/schema/data';

/**
 * 미래시 store(02 문서 4.1).
 *  future.plan       현재 보유·랭크·구매 여부, 픽업별 사용 계획, 보기 설정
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

export const FuturePlanSchema = z.object({
  /** 기준일. null이면 오늘(KST) */
  base: IsoDate.nullable(),
  holdings: Resources,
  ranks: z.object({ cm: z.string(), loh: z.string(), teamRace: z.string(), circle: z.string() }),
  pass: z.enum(['premium', 'normal']),
  purchases: z.object({
    dailyPack: z.boolean(),
    dailyPackDate: IsoDate.nullable(),
    selectTicket: z.boolean(),
    heukwoo: z.boolean(),
    medalShop: z.boolean(),
  }),
  monthlyShop: z.object({
    charTickets: z.number().int().min(0),
    supportTickets: z.number().int().min(0),
  }),
  /** simple: 시트 고정 기대값, calc: 가챠 계산(천장 포함) 기대값 */
  expectedMode: z.enum(['simple', 'calc']),
  simpleExpected: z.object({ chara: z.number().int().min(0), support: z.number().int().min(0) }),
  plans: z.record(z.string(), BannerPlanSchema),
  /** 계획 끝(요약·그래프 범위). null이면 마지막 픽업 */
  horizon: IsoDate.nullable(),
});
export type FuturePlan = z.infer<typeof FuturePlanSchema>;

export const DEFAULT_PLAN: FuturePlan = {
  base: null,
  holdings: { jewels: 0, charTickets: 0, supportTickets: 0, shards: 0 },
  ranks: { cm: '【그레이드】 A결 3위', loh: '【플레티넘 3】', teamRace: 'CLASS 5', circle: 'A+' },
  pass: 'normal',
  purchases: {
    dailyPack: false,
    dailyPackDate: null,
    selectTicket: false,
    heukwoo: false,
    medalShop: false,
  },
  monthlyShop: { charTickets: 0, supportTickets: 0 },
  expectedMode: 'simple',
  simpleExpected: { chara: 19500, support: 45000 },
  plans: {},
  horizon: null,
};

export const futurePlanStore = defineStore<FuturePlan>({
  name: 'future.plan',
  version: 1,
  schema: FuturePlanSchema,
  defaults: () => structuredClone(DEFAULT_PLAN),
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
  }),
]);
export type FutureOverride = z.infer<typeof OverrideSchema>;

export const futureOverridesStore = defineStore<FutureOverride>({
  name: 'future.overrides',
  kind: 'keyed',
  version: 1,
  schema: OverrideSchema,
});
