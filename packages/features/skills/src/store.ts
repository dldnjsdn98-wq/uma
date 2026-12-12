import { z } from 'zod';
import { defineStore } from '@uma/storage';

/** 직접 입력 대회(DECK-04·SKL-01). 0 = 미확인 */
export const customRaceSchema = z.object({
  ground: z.number().int().min(1).max(2),
  distance: z.number().int().min(100).max(4000),
  trackId: z.number().int().min(0).max(99999),
  turn: z.number().int().min(0).max(3),
  season: z.number().int().min(0).max(5),
  weather: z.number().int().min(0).max(4),
  condition: z.number().int().min(0).max(4),
  banned: z.array(z.string()),
});
export type CustomRace = z.infer<typeof customRaceSchema>;

const skillIds = z.array(z.string().regex(/^\d+$/));

/**
 * 스킬 도감 설정(store: skills.prefs, v2).
 * - 대회·각질 선택은 목표가 없을 때 쓰는 임시 선택이다. 목표가 있으면 activeGoalProfile을 우선한다.
 * - 북마크·필수(SKL-03, v2):
 *   - 목표가 없을 때: `base`의 북마크·필수.
 *   - 목표가 있을 때: 필수는 목표의 `adjustments.required` 하나(intent goal.setSkillRequired로 고친다),
 *     북마크는 `byGoal[목표 id].bookmarks`. null이면 base를 따르고, 처음 고칠 때 base를 복사한다(copy-on-write).
 *   - `byGoal`에 항목이 있으면 그 목표에 base.required를 한 번 넣었다는 뜻이다(marks.ts seedGoal).
 */
export const prefsV1Schema = z.object({
  raceId: z.string().nullable(),
  pace: z.enum(['escape', '1', '2', '3', '4']),
  useCustom: z.boolean(),
  custom: customRaceSchema,
  bookmarks: skillIds,
  required: skillIds,
});

export const marksSchema = z.object({
  bookmarks: skillIds,
  required: skillIds,
});
export type Marks = z.infer<typeof marksSchema>;

export const goalMarksSchema = z.object({
  /** null = base 북마크를 따름(아직 이 목표에서 고친 적 없음) */
  bookmarks: skillIds.nullable(),
});
export type GoalMarks = z.infer<typeof goalMarksSchema>;

export const prefsSchema = z.object({
  /** 고른 대회 id. null = 자동(진행 중이거나 다음 대회) */
  raceId: z.string().nullable(),
  /** 'escape' = 대도주, '1'~'4' = 도주·선행·선입·추입 */
  pace: z.enum(['escape', '1', '2', '3', '4']),
  useCustom: z.boolean(),
  custom: customRaceSchema,
  /** 목표가 없을 때의 북마크·필수 */
  base: marksSchema,
  /** 목표 id → 목표별 북마크 */
  byGoal: z.record(z.string(), goalMarksSchema),
});
export type SkillPrefs = z.infer<typeof prefsSchema>;

export const DEFAULT_CUSTOM: CustomRace = {
  ground: 1,
  distance: 2000,
  trackId: 0,
  turn: 0,
  season: 0,
  weather: 0,
  condition: 0,
  banned: [],
};

export const prefsStore = defineStore<SkillPrefs>({
  name: 'skills.prefs',
  version: 2,
  schema: prefsSchema,
  defaults: () => ({
    raceId: null,
    pace: '2',
    useCustom: false,
    custom: DEFAULT_CUSTOM,
    base: { bookmarks: [], required: [] },
    byGoal: {},
  }),
  migrations: {
    /** v1 → v2: 전역 북마크·필수를 base로 옮긴다(목표별 항목은 처음엔 없음, 데이터 손실 없음) */
    2: (prev) => {
      const { bookmarks, required, ...rest } = prefsV1Schema.parse(prev);
      return { ...rest, base: { bookmarks, required }, byGoal: {} } satisfies SkillPrefs;
    },
  },
});

/** 목록에 id를 넣거나 뺀다(순서 유지, 중복 없음) */
export function toggleId(list: readonly string[], id: string, on: boolean): string[] {
  const rest = list.filter((x) => x !== id);
  return on ? [...rest, id] : rest;
}
