import { z } from 'zod';
import { defineStore } from '@uma/storage';

/**
 * 구입장의 저장. 사진은 저장하지 않는다(SPB-06). 목표는 goal 기능이 가진다.
 * - skill-budget.state(v1): 보유 Pt, 할인, 균형, 후보 행. **칸을 더하지 않는다**: 업데이트 전에 열어 둔 탭이 다시 저장하면 그 탭이
 *   모르는 칸은 지워진다.
 * - skill-budget.sync(v1): 육성과 이으면서 더한 것(B19). 이어진 육성, 직접 고친 칸, 지운 후보, 다른 육성의 계획.
 * 화면과 계산은 둘을 합친 BudgetState만 쓴다(`joinState`·`splitState`). 둘은 한 트랜잭션으로 저장한다.
 */
const SkillId = z.string().regex(/^\d+$/);
const Pt = z.number().int().min(0).max(20000);

const ROW_SOURCES = ['photo', 'text', 'manual', 'training'] as const;
export type RowSource = (typeof ROW_SOURCES)[number];

const baseRowSchema = z.object({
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
type BaseRow = z.infer<typeof baseRowSchema>;

/** 행에 붙는 표시(B19) */
const markShape = {
  /** 직접 고친 칸. 육성에서 온 값으로 덮지 않는다 */
  locked: z.array(z.enum(['hintLv', 'cost', 'owned', 'reviewed'])).optional(),
  /** 육성의 값을 받은 행 */
  synced: z.literal(true).optional(),
};
const budgetRowSchema = baseRowSchema.extend(markShape);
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

const baseShape = {
  points: Pt,
  /** 상태 할인 0·4·10 */
  discount: z.union([z.literal(0), z.literal(4), z.literal(10)]),
  /** 균형 규칙 적용 */
  balance: z.boolean(),
};
const extraShape = {
  /** 상태 할인을 직접 골랐음 */
  discountByUser: z.literal(true).optional(),
  /** 지금 보이지 않는 육성의 계획(기록 id → 계획) */
  plans: z.record(z.string(), runPlanSchema).optional(),
};

/** 둘을 합친 것. 화면의 JSON 백업도 이 모양이다(앞 버전의 백업에는 더한 칸이 없다) */
export const budgetStateSchema = z.object({ ...planShape, ...baseShape, ...extraShape });
export type BudgetState = z.infer<typeof budgetStateSchema>;

const budgetBaseSchema = z.object({ ...baseShape, rows: z.array(baseRowSchema).max(2000) });
export type BudgetBase = z.infer<typeof budgetBaseSchema>;

export const budgetStore = defineStore<BudgetBase>({
  name: 'skill-budget.state',
  version: 1,
  schema: budgetBaseSchema,
  defaults: () => ({ points: 0, discount: 0, balance: true, rows: [] }),
});

const { pointsLocked, link, removed } = planShape;
const budgetSyncSchema = z.object({
  pointsLocked,
  link,
  removed,
  ...extraShape,
  /** 행의 표시. 그 사이 다른 스킬이 된 행에는 붙이지 않는다 */
  marks: z
    .array(z.object({ key: baseRowSchema.shape.key, skillId: SkillId.nullable(), ...markShape }))
    .max(2000)
    .optional(),
});
export type BudgetSync = z.infer<typeof budgetSyncSchema>;

export const budgetSyncStore = defineStore<BudgetSync>({
  name: 'skill-budget.sync',
  version: 1,
  schema: budgetSyncSchema,
  defaults: () => ({}),
});

/** 값이 있는 칸만. 없는 칸을 undefined로 두지 않는다 */
const present = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

export function joinState(base: BudgetBase, { marks = [], ...extra }: BudgetSync): BudgetState {
  const byKey = new Map(marks.map((x) => [x.key, x]));
  return {
    ...base,
    ...present(extra),
    rows: base.rows.map((r) => {
      const mark = byKey.get(r.key);
      if (!mark || mark.skillId !== r.skillId) return r;
      const { locked, synced } = mark;
      return { ...r, ...present({ locked, synced }) };
    }),
  };
}

export function splitState(s: BudgetState): [BudgetBase, BudgetSync] {
  const { points, discount, balance, rows, ...extra } = s;
  const marks = rows.flatMap(({ key, skillId, locked, synced }) =>
    locked || synced ? [{ key, skillId, ...present({ locked, synced }) }] : [],
  );
  return [
    {
      points,
      discount,
      balance,
      rows: rows.map(({ locked: _l, synced: _s, ...r }): BaseRow => r),
    },
    { ...present(extra), ...(marks.length ? { marks } : {}) },
  ];
}
