import { z } from 'zod';
import { defineStore } from '@uma/storage';

const Id = z.string().regex(/^\d+$/);
/** 표시 스탯의 최댓값 */
export const MAX_STAT = 2500;
const Stat = z.number().int().min(1).max(MAX_STAT).nullable();
const Grade = z.number().int().min(1).max(8);

/** 비교할 수 있는 주자 수(RUN-04) */
export const COMPARE_MIN = 2;
export const COMPARE_MAX = 4;
export const MAX_RUNNERS = 100;
export const MAX_SKILLS = 100;

/** 저장한 완성 주자 하나 */
export const runnerSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().max(40),
  cardId: Id.nullable(),
  stats: z.object({ speed: Stat, stamina: Stat, power: Stat, guts: Stat, wit: Stat }),
  /** 적성 칸(turf·middle·betweener …)별 등급 1~8. 모르는 칸은 없다 */
  aptitudes: z.partialRecord(
    z.enum([
      'turf',
      'dirt',
      'short',
      'mile',
      'middle',
      'long',
      'runner',
      'leader',
      'betweener',
      'chaser',
    ]),
    Grade,
  ),
  skillIds: z.array(Id).max(MAX_SKILLS),
  /**
   * 사진에서 읽고 아직 확인하지 않은 값의 열쇠: `stat:speed`, `apt:turf`, `skill:203781`.
   * 확인하기 전에는 분석에 쓰지 않는다
   */
  review: z.array(z.string().max(40)).max(MAX_SKILLS + 20),
});
export type Runner = z.infer<typeof runnerSchema>;

/** 완성 주자 목록(store: runners.state, v1). 사진은 저장하지 않는다(RUN-01) */
export const runnersStateSchema = z.object({
  activeId: z.string().nullable(),
  runners: z.array(runnerSchema).max(MAX_RUNNERS),
});
export type RunnersState = z.infer<typeof runnersStateSchema>;

export const runnersStore = defineStore<RunnersState>({
  name: 'runners.state',
  version: 1,
  schema: runnersStateSchema,
  defaults: () => ({ activeId: null, runners: [] }),
});
