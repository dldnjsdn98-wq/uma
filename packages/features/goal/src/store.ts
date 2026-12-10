import { z } from 'zod';
import { Goal } from '@uma/schema/goal';
import { defineStore } from '@uma/storage';

/**
 * 목표 목록과 현재 목표(store: goal.state, v1). 목표 프로필은 저장하지 않고 데이터로 다시 계산한다(GOAL-05).
 */
export const goalStateSchema = z.object({
  /** 현재 목표 id. null = 목표 없음 */
  activeId: z.string().nullable(),
  goals: z.array(Goal),
});
export type GoalState = z.infer<typeof goalStateSchema>;

export const goalStore = defineStore<GoalState>({
  name: 'goal.state',
  version: 1,
  schema: goalStateSchema,
  defaults: () => ({ activeId: null, goals: [] }),
});
