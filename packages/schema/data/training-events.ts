import { z } from 'zod';
import { dataFile, FileMeta, IsoDate, NumericId } from './common';

/**
 * 육성 이벤트(TRN-04, DECK 카드별 스킬 힌트) — 한국 서버 문구(인벤 이벤트 선택지 검색기, T01b).
 *
 * 파일
 * - events/chara/{cardId}.json    육성마(의상) 이벤트. 공통 이벤트는 빼고 `commonEventIds`로 가리킨다
 * - events/support/{supportId}.json 서포트 카드 이벤트
 * - events/common.json            공통 이벤트(레이스 결과, 새해, 컨디션 이벤트 등)
 * - events/scenario.json          시나리오 이벤트(인벤에 없어 따로 적은 것)
 */

export const StatKey = z.enum(['speed', 'stamina', 'power', 'guts', 'wit']);
export type StatKey = z.infer<typeof StatKey>;

/** 값 범위: "체력-30~-5" → value -30, max -5. 단일 값이면 max 없음 */
/** "랜덤으로", "A 또는 B"처럼 여러 후보 중 하나(또는 확률적으로 받음) */
const RandomFlag = { random: z.literal(true).optional() };
const Ranged = { value: z.number().int(), max: z.number().int().optional(), ...RandomFlag };

export const EventReward = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('stat'),
      /** all = 모든 파라미터, random = 파라미터 n개(count), lastTrained = 직전에 한 트레이닝에 따른 파라미터 */
      stat: z.union([StatKey, z.enum(['all', 'random', 'lastTrained'])]),
      count: z.number().int().positive().optional(),
      ...Ranged,
    })
    .strict(),
  /** 체력 */
  z.object({ type: z.literal('energy'), ...Ranged }).strict(),
  /** 최대 체력 */
  z.object({ type: z.literal('maxEnergy'), ...Ranged }).strict(),
  /** 컨디션(의욕) 단계 */
  z.object({ type: z.literal('mood'), ...Ranged }).strict(),
  z.object({ type: z.literal('skillPt'), ...Ranged }).strict(),
  /** 스킬 힌트. 링크 없는 문구("마장 상태 … 관계있는 스킬")는 skillId null, 레벨 미표기는 hintLv null */
  z
    .object({
      type: z.literal('skillHint'),
      skillId: NumericId.nullable(),
      nameKo: z.string(),
      hintLv: z.number().int().positive().nullable(),
      /** "힌트 LV+1~3"처럼 범위면 최댓값 */
      hintLvMax: z.number().int().positive().optional(),
      /**
       * 인벤 문구가 아닌 보정의 출처. 'jp' = 인벤에 빠져 있어 연결된 일본어 이벤트(jpRef)에서 채움,
       * 'name' = 링크 없는 문구를 카탈로그 스킬 이름으로 id를 찾음,
       * 'manual' = 보정 표(sources/training-events-kr/overrides.json, 사람이 확인)로 고침. 인벤 문구 그대로면 없음
       */
      fix: z.enum(['jp', 'name', 'manual']).optional(),
      ...RandomFlag,
    })
    .strict(),
  /** 스킬 직접 획득 */
  z
    .object({
      type: z.literal('skill'),
      skillId: NumericId.nullable(),
      nameKo: z.string(),
      ...RandomFlag,
    })
    .strict(),
  /** 컨디션 상태(『살찜 주의』, "정열 존: …" 등) 획득(gain) / 해소. "상태 이상 n개 해소"는 nameKo '상태 이상' + count */
  z
    .object({
      type: z.literal('status'),
      nameKo: z.string(),
      gain: z.boolean(),
      count: z.number().int().positive().optional(),
      ...RandomFlag,
    })
    .strict(),
  /** 우정도. target = 대상 이름(문구 그대로), null이면 "편성 서포트 카드 중 랜덤 count장" */
  z
    .object({
      type: z.literal('bond'),
      target: z.string().nullable(),
      count: z.number().int().positive().optional(),
      /** 대상 세부(예: "시나리오에 따른 NPC" 아래 줄의 "URA 아키카와 이사장") */
      detail: z.array(z.string()).optional(),
      ...Ranged,
    })
    .strict(),
  /** 연속 이벤트가 여기서 끝남("연속 이벤트 종료", "2회차 이벤트가 발생하지 않음") */
  z.object({ type: z.literal('chainEnd') }).strict(),
  /** 그 시나리오에만 있는 것(무인도의 '발전 Pt'). 게임의 말 그대로 적고, 양을 모르면 value 없음 */
  z
    .object({
      type: z.literal('scenario'),
      nameKo: z.string().min(1),
      value: z.number().int().optional(),
    })
    .strict(),
]);
export type EventReward = z.infer<typeof EventReward>;

/** 결과 분기: when = "성공 시", "G1", "공통", "또는" 같은 분기 이름(분기 없으면 null) */
export const EventOutcome = z
  .object({
    when: z.string().nullable(),
    rewards: z.array(EventReward),
    /** 해석하지 못한 보상 문구(원문 텍스트). 버리지 않고 남긴다 */
    raw: z.array(z.string()),
  })
  .strict();
export type EventOutcome = z.infer<typeof EventOutcome>;

export const EventChoice = z
  .object({
    /** 0부터, 화면의 선택지 순서 */
    index: z.number().int().nonnegative(),
    /** 선택지 문구(한국어). 선택지 없음이면 null */
    label: z.string().nullable(),
    /** choice = 고르는 선택지, none = (선택지 없음), condition = 발생 조건 분기("7승 이상", "교토 경기장 3~4승", "(이벤트①에서 1번째 선택지 선택)") */
    kind: z.enum(['choice', 'none', 'condition']),
    outcomes: z.array(EventOutcome),
  })
  .strict();
export type EventChoice = z.infer<typeof EventChoice>;

export const TrainingEvent = z
  .object({
    /** 소유자 안에서 안정적인 id: `{c|s|g}{소유자 id}-{이벤트명 해시 8자리}` */
    id: z.string().regex(/^[csg]\d+-[0-9a-f]{8}(?:-\d+)?$/),
    /** 한국어 이벤트명(단계 번호 제외, 화면 인식 대조용) */
    nameKo: z.string(),
    /** 연속 이벤트 단계(①②③ → 1·2·3). 없으면 null */
    step: z.number().int().positive().nullable(),
    /** 발생 조건 문구(있을 때만) */
    condition: z.array(z.string()).nullable(),
    choices: z.array(EventChoice),
    /** 일본어 원본(legacy 수집본) 이벤트 id. 연결하지 못하면 null */
    jpRef: z.string().nullable(),
  })
  .strict();
export type TrainingEvent = z.infer<typeof TrainingEvent>;

/** 앱 안 출처 표기(필수) */
export const EventsAttribution = z
  .object({
    /** 화면에 그대로 보여 줄 문구 */
    text: z.string(),
    url: z.string(),
    checkedAt: IsoDate,
  })
  .strict();
export type EventsAttribution = z.infer<typeof EventsAttribution>;

/** 인벤 code ↔ 저장소 카드·서포트 대조 결과. 불일치도 산출에서 빼지 않고 플래그로 남긴다 */
export const OwnerIdCheck = z
  .object({
    /** match = id·이름 일치, nameMismatch = id는 있으나 이름이 다름, unknownId = 카탈로그에 id 없음 */
    status: z.enum(['match', 'nameMismatch', 'unknownId']),
    /** 인벤 목록 표시 이름 */
    invenName: z.string(),
  })
  .strict();

export const TrainingEventsFile = z
  .object({
    schemaVersion: z.literal(1),
    meta: FileMeta,
    attribution: EventsAttribution,
    owner: z.object({ kind: z.enum(['support', 'chara']), id: NumericId }).strict(),
    idCheck: OwnerIdCheck,
    /** 육성마: 이 카드 목록에 함께 나오는 공통 이벤트 id(events/common.json) */
    commonEventIds: z.array(z.string()),
    items: z.array(TrainingEvent),
  })
  .strict();
export type TrainingEventsFile = z.infer<typeof TrainingEventsFile>;

export const TrainingEventsCommonFile = z
  .object({
    schemaVersion: z.literal(1),
    meta: FileMeta,
    attribution: EventsAttribution,
    items: z.array(TrainingEvent),
  })
  .strict();
export type TrainingEventsCommonFile = z.infer<typeof TrainingEventsCommonFile>;

/** 시나리오 이벤트. 결과를 확인하지 못한 선택지는 outcomes가 비어 있다 */
export const ScenarioEvent = TrainingEvent.extend({ scenarioId: z.string().min(1) }).strict();
export type ScenarioEvent = z.infer<typeof ScenarioEvent>;

export const ScenarioEventsFile = dataFile(ScenarioEvent);
export type ScenarioEventsFile = z.infer<typeof ScenarioEventsFile>;

/**
 * 이벤트 제목 색인(T15, 덱을 모를 때의 대조): 서포트·육성마 이벤트의 id·제목·주인만. 제목이 맞으면 그 주인 파일만 불러온다.
 * 공통 이벤트는 events/common.json으로 따로 읽어 여기 없다
 */
export const TrainingEventTitle = z
  .object({
    id: z.string(),
    nameKo: z.string(),
    owner: z.enum(['support', 'chara']),
    ownerId: NumericId,
  })
  .strict();
export type TrainingEventTitle = z.infer<typeof TrainingEventTitle>;

export const TrainingEventTitlesFile = z
  .object({
    schemaVersion: z.literal(1),
    meta: FileMeta,
    attribution: EventsAttribution,
    items: z.array(TrainingEventTitle),
  })
  .strict();
export type TrainingEventTitlesFile = z.infer<typeof TrainingEventTitlesFile>;
