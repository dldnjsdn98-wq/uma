/**
 * 육성 도우미 저장(TRN-06). 프레임·화면은 저장하지 않는다. 세션마다 기록(이벤트 소싱 log)과 목록 표시용 요약만 둔다.
 * - training.sessions(keyed): { id, createdAt, updatedAt, log, summary }
 * - training.settings(single): 지금 보는 세션, 오버레이 클릭 통과, 추천 보기와 끈 종류
 * - training.myEvents(keyed): 내 이벤트 기록(TRN-10)
 */
import { z } from 'zod';
import { defineStore } from '@uma/storage';
import { MY_EVENT_LIMITS, type MyEvent, type TrainingEntry } from '@uma/domain/training';

/** 기록 하나(형식 검사는 느슨하게: 순번·key·시각·종류만 확인하고 나머지는 상태 계산이 다룬다) */
const entrySchema = z
  .object({
    seq: z.number().int().nonnegative(),
    key: z.string().min(1).max(200),
    at: z.number(),
    kind: z.string().min(1).max(40),
  })
  .passthrough();

const nullableId = z.string().max(40).nullable();

export const summarySchema = z.object({
  trainee: nullableId,
  supports: z.array(nullableId).max(6),
  lastTurn: z.number().int().nullable(),
  stats: z.array(z.number().nullable()).max(5),
  hints: z.number().int().nonnegative(),
  ended: z.boolean(),
});
export type SessionSummary = z.infer<typeof summarySchema>;

export const sessionSchema = z.object({
  id: z.string().min(1).max(60),
  createdAt: z.string(),
  updatedAt: z.string(),
  log: z.array(entrySchema).max(20_000),
  summary: summarySchema,
});
export interface TrainingSessionRecord extends Omit<z.infer<typeof sessionSchema>, 'log'> {
  log: TrainingEntry[];
}

export const sessionsStore = defineStore<TrainingSessionRecord>({
  name: 'training.sessions',
  kind: 'keyed',
  version: 1,
  schema: sessionSchema as unknown as z.ZodType<TrainingSessionRecord>,
});

const settingsSchema = z.object({
  activeId: z.string().nullable(),
  clickThrough: z.boolean(),
  /** 추천 행동(TRN-13) 보기. 없으면 켬 */
  advice: z.boolean().optional(),
  /** 끈 추천 종류(AdviceGroup). 없으면 모두 켬. 모르는 값은 무시한다 */
  adviceOff: z.array(z.string().max(40)).max(20).optional(),
  /** 우마플랜 구독 중(TRN-16). 사용자가 직접 켠다. 없으면 끔 */
  umaPlan: z.boolean().optional(),
  /** AI에게 물어보기(TRN-17)에 쓸 제공자와 제공자마다 고른 모델. 키는 여기에 두지 않는다(`Platform.ai`가 기기에 암호화해 둔다) */
  ai: z
    .object({
      provider: z.string().max(20),
      models: z.record(z.string().max(20), z.string().max(200)),
    })
    .optional(),
  /** 턴이 있는 기록을 연 채 본 육성 시작 화면의 덱. 새 기록을 열 때 적고 지운다(D132) */
  nextDeck: z
    .object({
      key: z.string().max(200),
      at: z.number(),
      /** 그때 연 기록과 그 마지막 순번: 이 뒤에 읽은 이벤트·힌트는 새 육성의 것이다 */
      from: z.string().max(60).optional(),
      after: z.number().optional(),
      deck: z.object({
        scenario: z.string().max(100).nullish(),
        trainee: nullableId.optional(),
        supports: z.array(nullableId).max(6).optional(),
        parents: z.array(nullableId).max(2).optional(),
      }),
    })
    .nullish(),
});
export type TrainingSettings = z.infer<typeof settingsSchema>;

export const settingsStore = defineStore<TrainingSettings>({
  name: 'training.settings',
  version: 1,
  schema: settingsSchema,
  defaults: () => ({ activeId: null, clickThrough: false }),
});

const count = z.number().int().min(0);
/** 육성마다 AI에게 물은 횟수와 쓴 토큰(TRN-17). 최근 것만. 이 기기에서 쓴 양이라 백업에는 넣지 않는다 */
export const askUsageStore = defineStore({
  name: 'training.askUsage',
  version: 1,
  schema: z.object({
    runs: z.array(
      z.object({ id: z.string().max(60), asks: count, input: count, cached: count, output: count }),
    ),
  }),
  defaults: () => ({ runs: [] }),
});

const myEventChoiceSchema = z
  .object({
    label: z.string().max(MY_EVENT_LIMITS.label),
    result: z.string().max(MY_EVENT_LIMITS.result).nullable(),
  })
  .strict();

/**
 * 내 이벤트 기록(TRN-10): 공개 데이터에 없는 이벤트를 사용자가 본 대로(글자만, 화면 원본 없음).
 * training.myEvents(keyed, v1): id → MyEvent. 기기에 두고 백업에 넣는다. 서버로 보내지 않는다
 */
export const myEventSchema = z
  .object({
    id: z.string().min(1).max(60),
    title: z.string().min(1).max(MY_EVENT_LIMITS.title),
    choices: z.array(myEventChoiceSchema).max(MY_EVENT_LIMITS.choices),
    scenarioId: z.string().max(40).nullable(),
    owner: z
      .object({
        kind: z.enum(['support', 'chara', 'scenario', 'unknown']),
        id: z.string().max(40).nullable(),
      })
      .strict(),
    trainee: z.string().max(40).nullable(),
    picked: z.number().int().min(0).max(7).nullable(),
    memo: z.string().max(MY_EVENT_LIMITS.memo),
    savedAt: z.string(),
    updatedAt: z.string(),
  })
  .strict() satisfies z.ZodType<MyEvent>;

export const myEventsStore = defineStore<MyEvent>({
  name: 'training.myEvents',
  kind: 'keyed',
  version: 1,
  schema: myEventSchema,
});
