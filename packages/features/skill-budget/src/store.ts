import { z } from 'zod';
import { defineStore } from '@uma/storage';

/**
 * 구입장(store: skill-budget.state, v1). 사진은 저장하지 않는다(SPB-06). 목표는 goal 기능이 가진다.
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
});
export type StoredRow = z.infer<typeof budgetRowSchema>;

export const budgetStateSchema = z.object({
  points: Pt,
  /** 상태 할인 0·4·10 */
  discount: z.union([z.literal(0), z.literal(4), z.literal(10)]),
  /** 균형 규칙 적용 */
  balance: z.boolean(),
  rows: z.array(budgetRowSchema).max(2000),
});
export type BudgetState = z.infer<typeof budgetStateSchema>;

const DEFAULT_STATE: BudgetState = { points: 0, discount: 0, balance: true, rows: [] };

export const budgetStore = defineStore<BudgetState>({
  name: 'skill-budget.state',
  version: 1,
  schema: budgetStateSchema,
  defaults: () => ({ ...DEFAULT_STATE, rows: [] }),
});
