import { z } from 'zod';
import { GoalPace } from '@uma/schema/goal';
import { defineStore } from '@uma/storage';
import { APTITUDE_KEYS, type AptitudeKey } from '@uma/domain/grades';
import {
  BADGE_MAX,
  NOTE_MAX,
  POSITION_MODES,
  TREE_SIZE,
  fillDraft,
  type DraftNode,
} from '@uma/domain/lineage';

const Id = z.string().regex(/^\d+$/);
const Apt = z.enum(APTITUDE_KEYS as [AptitudeKey, ...AptitudeKey[]]);
const Factor = z.object({ type: Apt, stars: z.number().int().min(1).max(3) });

const Node = z.object({
  index: z.number().int().min(0).max(30),
  instanceId: z.string().min(1).max(80),
  cardId: z.string().regex(/^\d*$/),
  mode: z.enum(POSITION_MODES as ['auto', 'exact', 'branch', 'include']),
  factor: Factor.nullable(),
  factorLocked: z.boolean(),
  individualId: z.string().max(80).optional(),
  note: z.string().max(NOTE_MAX).optional(),
  badge: z.string().max(BADGE_MAX).optional(),
});
const Draft = z.array(Node).max(TREE_SIZE);

const Race = z.object({
  surface: z.enum(['turf', 'dirt']),
  distance: z.number().int().min(1000).max(4000),
  pace: GoalPace,
});

/** 가중치 상한(입력도 여기서 자른다) */
export const WEIGHT_MAX = { affinity: 5, skill: 5, red: 5, newTraining: 50 } as const;
const Weights = z.object({
  affinity: z.number().min(0).max(WEIGHT_MAX.affinity),
  skill: z.number().min(0).max(WEIGHT_MAX.skill),
  red: z.number().min(0).max(WEIGHT_MAX.red),
  newTraining: z.number().min(0).max(WEIGHT_MAX.newTraining),
});

export const settingsSchema = z.object({
  /** null = 목표의 주자 */
  runnerId: Id.nullable(),
  /** null = 목표의 대회 */
  race: Race.nullable(),
  /** null = 자동(A가 아닌 대회 종류, 없으면 거리) */
  output: Apt.nullable(),
  required: z.array(Id).max(6),
  pins: z.array(Id).max(2),
  preset: z.enum(['affinity', 'skill', 'balanced', 'custom']),
  weights: Weights,
  mode: z.enum(['precise', 'fast']),
  budgetMs: z.union([z.literal(15000), z.literal(60000), z.literal(180000)]),
  useIndividuals: z.boolean(),
  rentalId: z.string().nullable(),
});
export type PlannerSettings = z.infer<typeof settingsSchema>;

const Rental = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(80),
  record: z.object({
    position: z.number().int().min(1).max(6),
    confirmed: z.boolean(),
    cards: z.array(z.string().regex(/^\d*$/)).length(7),
    factors: z.array(Factor).length(7),
    skills: z.array(z.array(z.string().max(80)).max(20)).length(7),
  }),
});
export type SavedRental = z.infer<typeof Rental>;

/** 마지막으로 적용한 자동 설계의 대여 원본(편집 검사용) */
const Base = z.object({
  rentalStages: z.array(
    z.object({
      position: z.number().int(),
      trainingIndex: z.number().int(),
      kind: z.enum(['parent', 'grandparent', 'seed']),
      status: z.enum(['confirmed', 'planned', 'target']),
    }),
  ),
  rentalLocks: z.record(
    z.string(),
    z.object({
      cardId: z.string().optional(),
      key: z.string().optional(),
      factor: Factor.optional(),
      skills: z.array(z.string()).optional(),
    }),
  ),
});
export type PlanBase = z.infer<typeof Base>;

const Slot = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(80),
  created: z.string(),
  draft: Draft,
  settings: settingsSchema,
});
export type SavedSlot = z.infer<typeof Slot>;

/** 저장할 수 있는 대여 이력 수 */
export const RENTAL_MAX = 50;
/** 저장할 수 있는 슬롯 수 */
export const SLOT_MAX = 50;

export const plannerStateSchema = z.object({
  settings: settingsSchema,
  draft: Draft,
  base: Base.nullable(),
  rentals: z.array(Rental).max(RENTAL_MAX),
  slots: z.array(Slot).max(SLOT_MAX),
});
export type PlannerState = z.infer<typeof plannerStateSchema>;

const DEFAULT_SETTINGS: PlannerSettings = {
  runnerId: null,
  race: null,
  output: null,
  required: [],
  pins: [],
  preset: 'balanced',
  weights: { affinity: 0, skill: 1, red: 0.5, newTraining: 5 },
  mode: 'precise',
  budgetMs: 15000,
  useIndividuals: true,
  rentalId: null,
};

const DEFAULT_STATE: PlannerState = {
  settings: DEFAULT_SETTINGS,
  draft: fillDraft([], 'middle') as DraftNode[],
  base: null,
  rentals: [],
  slots: [],
};

/** 가계도 설정·초안(store: planner.state, v1). 탐색 결과는 저장하지 않는다 */
export const plannerStore = defineStore<PlannerState>({
  name: 'planner.state',
  version: 1,
  schema: plannerStateSchema,
  defaults: () => structuredClone(DEFAULT_STATE),
});

const filtersSchema = z.object({
  /** 실제 개체 가운데 계승 전용으로 표시한 것만(B12) */
  inheritOnly: z.boolean(),
});
export type PlannerFilters = z.infer<typeof filtersSchema>;

/**
 * 후보 거르기(store: planner.filters, v1). `planner.state`에 넣으면 이 칸을 모르는 예전 탭이 가계도를 저장할 때 지워져
 * 따로 둔다. 그래서 되돌리기 이력과 슬롯에는 들어가지 않는다
 */
export const plannerFiltersStore = defineStore<PlannerFilters>({
  name: 'planner.filters',
  version: 1,
  schema: filtersSchema,
  defaults: () => ({ inheritOnly: false }),
});
