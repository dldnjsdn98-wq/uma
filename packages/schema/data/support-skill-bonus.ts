import { z } from 'zod';
import { NumericId, dataFile } from './common';

/**
 * 가진 스킬의 수만큼 강해지는 고유 효과(support-skill-bonus.json, T07·T21). 이런 카드만 있다.
 * 세는 규칙 가운데 출처에 없는 것(고유·계승 고유·진화 스킬, 금색과 하위를 함께 가졌을 때)은 meta.notes에 '모름'으로 적는다.
 */
export const SupportSkillBonus = z
  .object({
    supportId: NumericId,
    /** 세는 스킬: 속도가 오름 / 가속이 오름 / 지구력을 회복 */
    skill: z.enum(['speed', 'accel', 'recovery']),
    /** 여기까지만 센다 */
    maxSkills: z.number().int().positive(),
    /** 고유 효과가 열리는 카드 레벨 */
    unlockLevel: z.number().int().positive(),
    bonus: z
      .object({
        /** 오르는 것: training = 트레이닝 효과(%), 나머지는 훈련마다 더 받는 양(보너스) */
        kind: z.enum(['training', 'speed', 'stamina', 'power', 'guts', 'wit', 'skillPt']),
        /** 스킬 하나마다 */
        perSkill: z.number().positive(),
        /** maxSkills개일 때(= perSkill × maxSkills) */
        max: z.number().positive(),
      })
      .strict(),
  })
  .strict()
  .refine((x) => x.bonus.perSkill * x.maxSkills === x.bonus.max, 'max ≠ perSkill × maxSkills');
export type SupportSkillBonus = z.infer<typeof SupportSkillBonus>;
export const SupportSkillBonusFile = dataFile(SupportSkillBonus);
export type SupportSkillBonusFile = z.infer<typeof SupportSkillBonusFile>;
