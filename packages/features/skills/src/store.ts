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

const skillId = z.string().regex(/^\d+$/);

/**
 * 스킬 도감 설정(store: skills.prefs, v1).
 * - 대회·각질 선택은 목표(T06) 전 임시 선택이다. T06 이후 activeGoalProfile을 우선한다.
 * - 북마크·필수는 스킬 id 목록(SKL-03).
 */
export const prefsSchema = z.object({
  /** 고른 대회 id. null = 자동(진행 중이거나 다음 대회) */
  raceId: z.string().nullable(),
  /** 'escape' = 대도주, '1'~'4' = 도주·선행·선입·추입 */
  pace: z.enum(['escape', '1', '2', '3', '4']),
  useCustom: z.boolean(),
  custom: customRaceSchema,
  bookmarks: z.array(skillId),
  required: z.array(skillId),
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
  version: 1,
  schema: prefsSchema,
  defaults: () => ({
    raceId: null,
    pace: '2',
    useCustom: false,
    custom: DEFAULT_CUSTOM,
    bookmarks: [],
    required: [],
  }),
});

/** 목록에 id를 넣거나 뺀다(순서 유지, 중복 없음) */
export function toggleId(list: readonly string[], id: string, on: boolean): string[] {
  const rest = list.filter((x) => x !== id);
  return on ? [...rest, id] : rest;
}
