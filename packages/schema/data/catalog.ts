import { z } from 'zod';
import { Aptitude, NumericId, ServerDates, dataFile } from './common';

export const Character = z
  .object({
    id: NumericId,
    /** 한국어 이름. 한국 미출시 등으로 미확인이면 null */
    name: z.string().nullable(),
    nameJa: z.string(),
    nameEn: z.string().nullable(),
    colorMain: z.string().nullable(),
    colorSub: z.string().nullable(),
    /**
     * 육성 목표 가운데 팬 수 목표(턴 순): 그 턴까지 모아야 하는 총 팬 수. 없으면 팬 수 목표가 없거나 모르는 육성마다.
     * 시나리오가 목표를 따로 정하면(`TrainingScenario.ownGoals`) 쓰지 않는다
     */
    fanGoals: z
      .array(
        z
          .object({ turn: z.number().int().min(1).max(78), fans: z.number().int().positive() })
          .strict(),
      )
      .min(1)
      .optional(),
  })
  .strict();
export type Character = z.infer<typeof Character>;
export const CharactersFile = dataFile(Character);
export type CharactersFile = z.infer<typeof CharactersFile>;

export const CardAptitudes = z
  .object({
    turf: Aptitude,
    dirt: Aptitude,
    short: Aptitude,
    mile: Aptitude,
    middle: Aptitude,
    long: Aptitude,
    runner: Aptitude,
    leader: Aptitude,
    betweener: Aptitude,
    chaser: Aptitude,
  })
  .strict();
export type CardAptitudes = z.infer<typeof CardAptitudes>;

export const StatBlock = z
  .object({
    speed: z.number(),
    stamina: z.number(),
    power: z.number(),
    guts: z.number(),
    wit: z.number(),
  })
  .strict();
export type StatBlock = z.infer<typeof StatBlock>;

export const CardSkills = z
  .object({
    unique: z.array(NumericId),
    innate: z.array(NumericId),
    awakening: z.array(NumericId),
    event: z.array(NumericId),
    /** 진화 스킬 id(한국 서버 확인분) */
    evolution: z.array(NumericId),
  })
  .strict();

/** 육성 카드(6자리 id = 캐릭터 4자리 + 의상 2자리) */
export const Card = z
  .object({
    id: NumericId,
    characterId: NumericId,
    /** 한국어 캐릭터명(미확인 null) */
    name: z.string().nullable(),
    /** 한국어 의상명(미확인 null) */
    title: z.string().nullable(),
    nameJa: z.string(),
    titleJa: z.string(),
    /** 초기 별(1~3) */
    rarity: z.number().int().min(1).max(3),
    limited: z.boolean(),
    /** 성장률(%) */
    growth: StatBlock,
    aptitudes: CardAptitudes,
    skills: CardSkills,
    dates: ServerDates,
  })
  .strict();
export type Card = z.infer<typeof Card>;
export const CardsFile = dataFile(Card);
export type CardsFile = z.infer<typeof CardsFile>;

export const SupportType = z.enum(['speed', 'stamina', 'power', 'guts', 'wit', 'friend', 'group']);
export type SupportType = z.infer<typeof SupportType>;

/** 서포트 카드(5자리 id). rarity 1=R, 2=SR, 3=SSR */
export const Support = z
  .object({
    id: NumericId,
    characterId: NumericId.nullable(),
    name: z.string().nullable(),
    title: z.string().nullable(),
    nameJa: z.string(),
    titleJa: z.string(),
    rarity: z.number().int().min(1).max(3),
    type: SupportType,
    /** 힌트로 얻는 스킬 */
    hintSkills: z.array(NumericId),
    /** 이벤트로 얻는 스킬 */
    eventSkills: z.array(NumericId),
    dates: ServerDates,
  })
  .strict();
export type Support = z.infer<typeof Support>;
export const SupportsFile = dataFile(Support);
export type SupportsFile = z.infer<typeof SupportsFile>;
