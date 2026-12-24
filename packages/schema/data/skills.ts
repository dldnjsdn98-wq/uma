import { z } from 'zod';
import { NumericId, dataFile } from './common';

/** 목록·검색·조건 판정용 슬림 인덱스(skills/index.json) */
export const SkillIndexItem = z
  .object({
    id: NumericId,
    name: z.string(),
    /** 한국 서버 명칭 확인 여부 */
    localized: z.boolean(),
    rarity: z.number().int(),
    /** 원본 skillCategory. 미확인 null */
    category: z.number().int().nullable(),
    inherited: z.boolean(),
    passive: z.boolean(),
    factorEligible: z.boolean(),
    /** 스킬 단독 기본 비용(하위 누적·힌트 할인 전). 고유 등 비용 없음은 null */
    cost: z.number().int().nullable(),
    /** 같은 계열 상·하위 스킬 */
    versions: z.array(NumericId),
    parents: z.array(NumericId),
    /**
     * 진화 스킬(rarity 6)이 어느 스킬에서 바뀐 것인지. 진화 스킬이 아니거나 원본에 없으면 필드 자체가 없다.
     * (T01, 계약 변경: 추가)
     */
    evolvesFrom: z
      .object({
        /** 진화하기 전 스킬 */
        skillId: NumericId,
        /** 진화시키는 육성 카드. 시나리오 진화는 null */
        cardId: NumericId.nullable(),
        /** 진화시키는 시나리오의 GameTora 번호(scenarios.json의 id가 아니다). 카드 진화는 null */
        scenario: z.number().int().nullable(),
      })
      .strict()
      .optional(),
    /** 발동 조건식(precondition@condition 분리 전 원문) 목록 */
    conditionGroups: z.array(
      z.object({ precondition: z.string(), condition: z.string() }).strict(),
    ),
    /** 힌트로 주는 서포트 id */
    hintSupports: z.array(NumericId),
    /** 이벤트로 주는 서포트 id */
    eventSupports: z.array(NumericId),
  })
  .strict();
export type SkillIndexItem = z.infer<typeof SkillIndexItem>;
export const SkillIndexFile = dataFile(SkillIndexItem);
export type SkillIndexFile = z.infer<typeof SkillIndexFile>;

export const SkillEffect = z
  .object({
    type: z.number().int(),
    value: z.number(),
    /**
     * 효과 대상(원본 target 코드). null·1 = 자신.
     * 그 밖은 다른 주자: 감소 효과·흥분(13)은 상대(4·7·9·10·18~21·23 등, 디버프),
     * 증가 효과는 아군·팀(11·22·24 등). 코드별 정확한 범위는 원본 미문서화.
     */
    target: z.number().int().nullable(),
  })
  .strict();

/** 상세(지연 로딩, skills/details.json) */
export const SkillDetail = z
  .object({
    id: NumericId,
    nameJa: z.string().nullable(),
    description: z.string(),
    groups: z.array(
      z
        .object({
          /** 기본 지속시간(1/10000초) */
          baseTime: z.number().nullable(),
          /**
           * 재발동 간격(1/10000초, 거리 보정 전). null = 원본에 없음(재발동 정보 미제공).
           * (T05 SKL-04, 계약 변경: 추가)
           */
          cooldown: z.number().nullable(),
          precondition: z.string(),
          condition: z.string(),
          effects: z.array(SkillEffect),
        })
        .strict(),
    ),
  })
  .strict();
export type SkillDetail = z.infer<typeof SkillDetail>;
export const SkillDetailsFile = dataFile(SkillDetail);
export type SkillDetailsFile = z.infer<typeof SkillDetailsFile>;

export const SkillConditionDefinition = z
  .object({
    name: z.string(),
    desc: z.string(),
    example: z.string(),
    exampleMeaning: z.string(),
    note: z.string(),
    values: z.string(),
  })
  .strict();
export const SkillConditionsFile = dataFile(SkillConditionDefinition);
export type SkillConditionsFile = z.infer<typeof SkillConditionsFile>;

export const InheritedSkill = z
  .object({
    id: NumericId,
    originalId: NumericId,
    name: z.string(),
    cards: z.array(NumericId),
    description: z.string(),
  })
  .strict();
export const InheritedSkillsFile = dataFile(InheritedSkill);
export type InheritedSkillsFile = z.infer<typeof InheritedSkillsFile>;
