import { z } from 'zod';
import { defineStore } from '@uma/storage';

/**
 * 구입장(store: skill-budget.state, v1). B19에서 더한 칸은 모두 선택이라 앞 버전의 기록과 백업을 그대로 읽는다. 사진은 저장하지 않는다(SPB-06). 목표는 goal 기능이 가진다.
 */
const SkillId = z.string().regex(/^\d+$/);
const Pt = z.number().int().min(0).max(20000);

const ROW_SOURCES = ['photo', 'text', 'manual', 'training'] as const;
export type RowSource = (typeof ROW_SOURCES)[number];

const budgetRowSchema = z.object({
  key: z.string().min(1).max(64),
  /** null = 이름 선택 필요(같은 이름 후보는 options) */
  skillId: SkillId.nullable(),
  name: z.string().max(80),
  options: z.array(SkillId).max(20),
  hintLv: z.number().int().min(0).max(5).nullable(),
  /** 확인한 총비용. null = 힌트 Lv로 자동 계산 */
  cost: Pt.nullable(),
  screenCost: Pt.nullable(),
  reviewed: z.boolean(),
  owned: z.boolean(),
  required: z.boolean(),
  /** 우선 구매를 직접 켜거나 껐음. 없으면 목표가 요구하는 스킬을 자동으로 우선 구매로 본다(D122) */
  requiredByUser: z.boolean().optional(),
  source: z.enum(ROW_SOURCES),
  /** 근거 원문(사진·텍스트에서 읽은 부분) */
  raw: z.string().max(400),
  /** 직접 고친 칸(B19). 육성에서 온 값으로 덮지 않는다 */
  locked: z.array(z.enum(['hintLv', 'cost', 'owned', 'reviewed'])).optional(),
  /** 육성의 값을 받은 행(B19) */
  synced: z.literal(true).optional(),
});
export type StoredRow = z.infer<typeof budgetRowSchema>;

/** 이어진 육성에서 마지막으로 받은 값 */
const linkSchema = z.object({
  activeId: z.string().min(1).max(100),
  turn: z.number().int().nullable(),
  observedAt: z.number().nullable(),
  ptState: z.enum(['pending', 'stale', 'confirmed']),
  /** null = 모름(0 Pt와 다르다) */
  points: Pt.nullable(),
  candidatesState: z.enum(['unread', 'partial', 'ready']),
  /** 화면 비용으로 안 상태 할인 */
  discount: z.union([z.literal(4), z.literal(10)]).nullable(),
});

/** 육성마다 따로인 칸 */
const planShape = {
  /** 육성의 Pt를 모르면 0이고, 아는지는 link에 있다 */
  points: Pt,
  /** 보유 Pt를 직접 적었음 */
  pointsLocked: z.literal(true).optional(),
  rows: z.array(budgetRowSchema).max(2000),
  link: linkSchema.optional(),
  /** 직접 지운 후보와 그때 배운 것이었는지. 육성에서 다시 들어오지 않게 한다 */
  removed: z
    .array(z.object({ skillId: SkillId, owned: z.boolean() }))
    .max(2000)
    .optional(),
};
const runPlanSchema = z.object(planShape);
export type RunPlan = z.infer<typeof runPlanSchema>;
export const PLAN_KEYS = Object.keys(planShape) as (keyof RunPlan)[];

export const budgetStateSchema = z.object({
  ...planShape,
  /** 상태 할인 0·4·10 */
  discount: z.union([z.literal(0), z.literal(4), z.literal(10)]),
  /** 균형 규칙 적용 */
  balance: z.boolean(),
  /** 상태 할인을 직접 골랐음 */
  discountByUser: z.literal(true).optional(),
  /** 지금 보이지 않는 육성의 계획(기록 id → 계획) */
  plans: z.record(z.string(), runPlanSchema).optional(),
});
export type BudgetState = z.infer<typeof budgetStateSchema>;

const DEFAULT_STATE: BudgetState = { points: 0, discount: 0, balance: true, rows: [] };

export const budgetStore = defineStore<BudgetState>({
  name: 'skill-budget.state',
  version: 1,
  schema: budgetStateSchema,
  defaults: () => ({ ...DEFAULT_STATE, rows: [] }),
});
