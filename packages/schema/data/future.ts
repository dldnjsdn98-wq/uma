import { z } from 'zod';
import { FileMeta, IsoDate, NumericId, ServerDates, SourceRef } from './common';
import { RunningStyle } from './margins';

/**
 * 미래시 계산기 데이터(FUT, T14). 파일: future/{income,banners,events,gacha-rules,opinions}.json
 * 한·일 격차 모델은 공용 kr-jp-offset.json을 쓴다(DOM-08).
 * 날짜 해석 순서(미래시 전용): krDate → krEstimated(시트·수집 단계에서 붙인 값) → 격차 모델(jpDate).
 */

/** 재화 4종(시트와 같은 순서). */
export const Resources = z
  .object({
    jewels: z.number().int(),
    charTickets: z.number().int(),
    supportTickets: z.number().int(),
    shards: z.number().int(),
  })
  .strict();
export type Resources = z.infer<typeof Resources>;

/** 수입원 카테고리(시트의 수입원 시트와 1:1, FUT-02). */
export const INCOME_CATEGORIES = [
  'daily-mission',
  'daily-jewel-pack',
  'team-race',
  'circle',
  'scenario-login',
  'g1-mission',
  'new-chara',
  'paka-live',
  'champions-meeting',
  'league-of-heroes',
  'monthly-match',
  'training-pass',
  'event',
  'racing-carnival',
  'legend-race',
  'strongest-team',
  'takion-research',
  'trainer-exam',
  'masters-challenge',
  'misc',
  'package-select',
  'package-heukwoo',
  'monthly-shop',
] as const;
export const IncomeCategory = z.enum(INCOME_CATEGORIES);
export type IncomeCategory = z.infer<typeof IncomeCategory>;

/**
 * 수입원 분류(FUT-02). 시트의 'PVP 보상' 탭처럼 대전 콘텐츠 보상을 PVP로 묶는다.
 * routine 매일·매월 고정 / pvp 대전(팀 레이스·챔피언스 미팅·리그 오브 히어로스·먼슬리 매치)
 * event 기간 이벤트 / campaign 시나리오·로그인·캠페인 / purchase 과금 상품
 */
export const INCOME_GROUPS = ['routine', 'pvp', 'event', 'campaign', 'purchase'] as const;
export const IncomeGroup = z.enum(INCOME_GROUPS);
export type IncomeGroup = z.infer<typeof IncomeGroup>;

export const INCOME_CATEGORY_GROUP: Readonly<Record<IncomeCategory, IncomeGroup>> = {
  'daily-mission': 'routine',
  circle: 'routine',
  'training-pass': 'routine',
  'monthly-shop': 'routine',
  'team-race': 'pvp',
  'champions-meeting': 'pvp',
  'league-of-heroes': 'pvp',
  'monthly-match': 'pvp',
  event: 'event',
  'racing-carnival': 'event',
  'legend-race': 'event',
  'strongest-team': 'event',
  'takion-research': 'event',
  'trainer-exam': 'event',
  'masters-challenge': 'event',
  'new-chara': 'event',
  'scenario-login': 'campaign',
  'g1-mission': 'campaign',
  'paka-live': 'campaign',
  misc: 'campaign',
  'daily-jewel-pack': 'purchase',
  'package-select': 'purchase',
  'package-heukwoo': 'purchase',
};

/** 랭크·등급별 보상표 id */
export const REWARD_TABLE_IDS = [
  'cm',
  'cm-legacy',
  'loh',
  'loh-legacy',
  'team-race',
  'circle',
  'training-pass',
] as const;
export const RewardTableId = z.enum(REWARD_TABLE_IDS);
export type RewardTableId = z.infer<typeof RewardTableId>;

/** 표를 고르는 사용자 입력 키(FUT-01) */
export const RankKey = z.enum(['cm', 'loh', 'teamRace', 'circle', 'pass']);
export type RankKey = z.infer<typeof RankKey>;

export const RewardTable = z
  .object({
    id: RewardTableId,
    rankKey: RankKey,
    label: z.string(),
    /** 분류(PVP 보상 탭의 챔피언스 미팅·리그 오브 히어로스·팀 레이스 = pvp) */
    group: IncomeGroup,
    rows: z.array(z.object({ rank: z.string(), reward: Resources }).strict()).min(1),
  })
  .strict();
export type RewardTable = z.infer<typeof RewardTable>;

/**
 * 보상 정의.
 * - fixed: 고정 값
 * - table: 랭크·등급·패스 종류에 따라 표에서 고름
 * - monthlyShop: 월초 상점 교환(말·서포트 티켓 수는 사용자 입력, 조각은 메달 상점 구매 시 1)
 */
export const RewardSpec = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('fixed'), value: Resources }).strict(),
  z.object({ kind: z.literal('table'), table: RewardTableId }).strict(),
  z.object({ kind: z.literal('monthlyShop') }).strict(),
]);
export type RewardSpec = z.infer<typeof RewardSpec>;

/** 과금 상품 조건: 해당 상품을 산 기간에만 들어오는 수입(패키지 effect 'offers'가 가리킨다) */
export const PurchaseCondition = z.enum(['selectTicket', 'heukwoo']);
export type PurchaseCondition = z.infer<typeof PurchaseCondition>;

/** 날짜가 정해진 단발 수입(시트 수입원 시트의 한 줄). */
export const IncomeItem = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    category: IncomeCategory,
    name: z.string(),
    dates: ServerDates,
    reward: RewardSpec,
    condition: PurchaseCondition.optional(),
    sources: z.array(SourceRef).optional(),
    note: z.string().optional(),
  })
  .strict();
export type IncomeItem = z.infer<typeof IncomeItem>;

/**
 * 반복 수입 규칙(매일·매주·매월). 날짜는 한국 서버 기준.
 * start가 null이면 처음부터. 과금 상품(데일리 쥬얼팩 등)은 규칙이 아니라 패키지(FuturePackage)와 구매 일정으로 만든다.
 */
export const IncomeRule = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    category: IncomeCategory,
    name: z.string(),
    every: z.enum(['day', 'week', 'month']),
    start: IsoDate.nullable(),
    end: IsoDate.nullable(),
    /** every=month일 때 지급일(1~28) */
    dayOfMonth: z.number().int().min(1).max(28).optional(),
    reward: RewardSpec,
    condition: PurchaseCondition.optional(),
    note: z.string().optional(),
  })
  .strict();
export type IncomeRule = z.infer<typeof IncomeRule>;

/**
 * 과금 상품의 효과(FUT-01 구매 계획). 사용자는 패키지와 구매 기간(시작~끝, 횟수)을 고른다.
 * - dailyJewels: 산 날부터 days일 동안 매일 지급(첫날 first, 나머지 daily). 기간 안에서 days일마다 다시 산다
 * - offers: 그 기간에 나온 해당 조건 수입 항목(선택권·흑우팩 보너스 쥬얼)을 받는다
 * - tableRank: 그 기간의 보상표 랭크를 바꾼다(트레이닝 패스 프리미엄, 기본은 fallback)
 * - monthlyShopShard: 그 기간의 월초 상점에서 무지개 조각을 더 받는다(메달 상점)
 */
export const PackageEffect = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('dailyJewels'),
      days: z.number().int().positive(),
      first: Resources,
      daily: Resources,
    })
    .strict(),
  z.object({ kind: z.literal('offers'), condition: PurchaseCondition }).strict(),
  z
    .object({
      kind: z.literal('tableRank'),
      table: RewardTableId,
      rank: z.string(),
      fallback: z.string(),
    })
    .strict(),
  z.object({ kind: z.literal('monthlyShopShard'), shards: z.number().int().min(0) }).strict(),
]);
export type PackageEffect = z.infer<typeof PackageEffect>;

export const FuturePackage = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    name: z.string(),
    effect: PackageEffect,
    sources: z.array(SourceRef),
  })
  .strict();
export type FuturePackage = z.infer<typeof FuturePackage>;

export const FutureIncomeFile = z
  .object({
    schemaVersion: z.literal(1),
    meta: FileMeta,
    tables: z.array(RewardTable),
    packages: z.array(FuturePackage),
    rules: z.array(IncomeRule),
    items: z.array(IncomeItem),
  })
  .strict();
export type FutureIncomeFile = z.infer<typeof FutureIncomeFile>;

/** 픽업 종류(FUT-03): 말 / 서포트 / 말+서포트 */
export const BannerKind = z.enum(['chara', 'support', 'both']);
export type BannerKind = z.infer<typeof BannerKind>;

export const FutureBanner = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    name: z.string(),
    kind: BannerKind,
    /** 시작일(서버 기준 날짜) */
    dates: ServerDates,
    /** 한국 종료일(확정·예상) */
    endKr: IsoDate.nullable(),
    freePulls: z.number().int().min(0),
    /** 셀렉트 가챠 동시 진행 */
    select: z.boolean(),
    /** 대상 카드(도감 id). 매핑되지 않은 이름은 targetNames에 남긴다 */
    targets: z.object({ cards: z.array(NumericId), supports: z.array(NumericId) }).strict(),
    targetNames: z.array(z.string()),
    note: z.string().nullable(),
    sources: z.array(SourceRef),
  })
  .strict();
export type FutureBanner = z.infer<typeof FutureBanner>;
export const FutureBannersFile = z
  .object({ schemaVersion: z.literal(1), meta: FileMeta, items: z.array(FutureBanner) })
  .strict();
export type FutureBannersFile = z.infer<typeof FutureBannersFile>;

/** 이벤트 미래시 종류(FUT-03b) */
export const FUTURE_EVENT_KINDS = [
  'champions-meeting',
  'league-of-heroes',
  'legend-race',
  'monthly-match',
  'team-race-season',
  'story-event',
  'racing-carnival',
  'strongest-team',
  'takion-research',
  'trainer-exam',
  'masters-challenge',
  'scenario',
  'anniversary',
  'campaign',
  'new-chara',
  'gacha',
  'other',
] as const;
export const FutureEventKind = z.enum(FUTURE_EVENT_KINDS);
export type FutureEventKind = z.infer<typeof FutureEventKind>;

export const FutureEvent = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    kind: FutureEventKind,
    /** 한국어 이름(매핑 실패 시 일본어 원문) */
    name: z.string(),
    /** 일본어 원문 제목(일본 공지 수집분) */
    nameJa: z.string().nullable(),
    /** 시작일 */
    dates: ServerDates,
    /** 일본 기준 기간(일). 한국 종료일 예상에 쓴다 */
    durationDays: z.number().int().min(0).nullable(),
    /** 요약: 코스·조건·특징 */
    summary: z.string().nullable(),
    /** 대회 코스(챔피언스 미팅 등). 경기장·거리·마장 */
    course: z
      .object({
        trackName: z.string().nullable(),
        distance: z.number().int().nullable(),
        ground: z.enum(['turf', 'dirt']).nullable(),
      })
      .strict()
      .nullable(),
    /** 보상: 수입원 항목 id(FUT-02와 같은 항목) */
    incomeIds: z.array(z.string()),
    sources: z.array(SourceRef),
  })
  .strict();
export type FutureEvent = z.infer<typeof FutureEvent>;
export const FutureEventsFile = z
  .object({ schemaVersion: z.literal(1), meta: FileMeta, items: z.array(FutureEvent) })
  .strict();
export type FutureEventsFile = z.infer<typeof FutureEventsFile>;

/** 유튜버가 권한 주자. 의상까지 확실히 이어지는 카드만 cardId를 적는다 */
export const FutureOpinionRunner = z
  .object({ name: z.string(), cardId: NumericId.nullable(), styles: z.array(RunningStyle) })
  .strict();
export type FutureOpinionRunner = z.infer<typeof FutureOpinionRunner>;

/** 픽업·일정에 붙는 유튜버 의견 한 줄(FUT-03·03b). 보여 주기만 하고 계산·정렬·기본값에는 쓰지 않는다 */
export const FutureOpinion = z
  .object({
    /** 픽업(FutureBanner.id) 또는 일정(FutureEvent.id) */
    target: z.object({ kind: z.enum(['banner', 'event']), id: z.string() }).strict(),
    videoId: z.string(),
    /** 영상 시각(초). 모르면 null */
    at: z.number().int().min(0).nullable(),
    /** 무엇에 대한 의견인가(카드 이름 등) */
    subject: z.string().nullable(),
    text: z.string().nullable(),
    /** 추천 주자(영상에 적힌 순서, 순위 아님) */
    runners: z.array(FutureOpinionRunner),
    /** 영상이 전제하는 계정(추입 계정 등) */
    basis: z.string().nullable(),
    /** 이 날(한국)까지만 보인다 */
    until: IsoDate.nullable(),
  })
  .strict();
export type FutureOpinion = z.infer<typeof FutureOpinion>;
export const FutureOpinionsFile = z
  .object({
    schemaVersion: z.literal(1),
    meta: FileMeta,
    videos: z.array(
      z
        .object({ id: z.string(), channel: z.string(), url: z.string(), publishedAt: IsoDate })
        .strict(),
    ),
    items: z.array(FutureOpinion),
  })
  .strict();
export type FutureOpinionsFile = z.infer<typeof FutureOpinionsFile>;

/** 가챠 풀 규칙(FUT-06) */
export const GachaPoolRule = z
  .object({
    /** SSR 전체 확률 */
    ssrRate: z.number().min(0).max(1),
    /** 픽업 대상 1장당 확률 */
    pickupRate: z.number().min(0).max(1),
    /** 천장: 이 횟수마다 픽업 1장 교환 */
    exchangePulls: z.number().int().positive(),
    /** 목표 장수 상한(서포트 풀돌 5장, 말 1장) */
    maxCopies: z.number().int().positive(),
  })
  .strict();
export type GachaPoolRule = z.infer<typeof GachaPoolRule>;

export const GachaRulesFile = z
  .object({
    schemaVersion: z.literal(1),
    meta: FileMeta,
    pullCost: z.number().int().positive(),
    tenPullCost: z.number().int().positive(),
    pools: z.object({ chara: GachaPoolRule, support: GachaPoolRule }).strict(),
    /** 무지개 조각 → 한계돌파석 1개 */
    shardsPerStone: z.number().int().positive(),
    /** 단순 모드 고정 기대값(쥬얼, 시트 기본값) */
    simpleExpected: z.object({ chara: z.number().int(), support: z.number().int() }).strict(),
  })
  .strict();
export type GachaRulesFile = z.infer<typeof GachaRulesFile>;
