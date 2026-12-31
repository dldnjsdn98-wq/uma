import { z } from 'zod';
import { defineStore } from '@uma/storage';
import { GoalPace } from '@uma/schema/goal';

const Grade = z.enum(['S', 'A', 'B', 'C', 'D', 'E', 'F', 'G']);
const Stat = z.number().int().min(1).max(2500);
const Mode = z.enum(['off', 'expected']);
const Counts = z.record(z.string(), z.number().int().min(0).max(20));

/** 온존 계산 입력(GOAL-06). 마지막 입력을 기억한다 */
export const staminaInputSchema = z.object({
  courseKey: z.string(),
  /** 고른 대회 프리셋(없으면 직접 고른 코스) */
  competitionId: z.string().nullable(),
  condition: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  pace: GoalPace,
  stats: z.object({ speed: Stat, stamina: Stat, power: Stat, guts: Stat, wit: Stat }),
  bonus: z.object({
    speed: z.number().int().min(0).max(1000),
    stamina: z.number().int().min(0).max(1000),
  }),
  aptitude: z.object({ distance: Grade, style: Grade }),
  mood: z.union([z.literal(-2), z.literal(-1), z.literal(0), z.literal(1), z.literal(2)]),
  recoveries: Counts,
  debuffs: Counts,
  positionKeep: Mode,
  downhill: Mode,
  temptation: Mode,
  mode: z.enum(['normal', 'extreme']),
  /** 코스·각질을 마지막으로 채운 목표(자동 채우기를 목표마다 한 번만 하려고 둔다) */
  filledFrom: z.string().optional(),
});
export type StaminaForm = z.infer<typeof staminaInputSchema>;

export const DEFAULT_FORM: StaminaForm = {
  courseKey: '10606',
  competitionId: null,
  condition: 1,
  pace: '3',
  stats: { speed: 1600, stamina: 1000, power: 1200, guts: 800, wit: 1000 },
  bonus: { speed: 0, stamina: 0 },
  aptitude: { distance: 'A', style: 'A' },
  mood: 2,
  recoveries: {},
  debuffs: {},
  positionKeep: 'expected',
  downhill: 'expected',
  temptation: 'off',
  mode: 'normal',
};

export const staminaStore = defineStore<StaminaForm>({
  name: 'stamina.input',
  version: 1,
  schema: staminaInputSchema,
  defaults: () => structuredClone(DEFAULT_FORM),
});
