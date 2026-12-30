/**
 * 육성 도우미 저장(TRN-06). 프레임·화면은 저장하지 않는다. 세션마다 기록(이벤트 소싱 log)과 목록 표시용 요약만 둔다.
 * - training.sessions(keyed): { id, createdAt, updatedAt, log, summary }
 * - training.settings(single): 지금 보는 세션, 오버레이 클릭 통과, 추천 보기와 끈 종류, 게임 화면 위에 표시
 * - training.myEvents(keyed): 내 이벤트 기록(TRN-10)
 * - training.ai(single): AI에게 물어보기의 제공자와 모델(TRN-17)
 * - training.aiDevice(single): 이 기기에서 한 동의와 쓴 토큰 수. 백업에 넣지 않는다
 * - training.faces·training.runFaces(single): 익힌 얼굴과 이번 육성에서 본 얼굴의 서명(TRN-18). 이 기기에만 둔다: 백업·로그·AI에 넣지 않는다
 */
import { z } from 'zod';
import type { AiProvider } from '@uma/platform';
import { defineStore } from '@uma/storage';
import {
  MY_EVENT_LIMITS,
  STAT_KEYS,
  type KnownFace,
  type MyEvent,
  type RunFace,
  type TrainingEntry,
} from '@uma/domain/training';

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
  /** 추천을 게임 화면 위에 표시(T26, 안드로이드). 없으면 켬 */
  adviceOnScreen: z.boolean().optional(),
  /** 우마플랜 구독 중(TRN-16). 사용자가 직접 켠다. 없으면 끔 */
  umaPlan: z.boolean().optional(),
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

const aiModelSchema = z.object({ id: z.string().min(1).max(100), name: z.string().max(200) });
/** 이 앱이 모르는 제공자(더 새 앱의 백업)는 버린다 */
const aiProvider = z.enum(['claude', 'gemini']) satisfies z.ZodType<AiProvider>;

const aiSchema = z.object({
  provider: aiProvider.nullable().catch(null),
  /** 제공자마다 사용자가 고른 모델 */
  models: z.object({ claude: aiModelSchema.optional(), gemini: aiModelSchema.optional() }),
});
export type AiSettings = z.infer<typeof aiSchema>;

/** 고른 제공자와 모델(TRN-17). 키는 여기에 없다: 기기의 암호화된 곳에만 있다(`Platform.ai`) */
export const aiStore = defineStore<AiSettings>({
  name: 'training.ai',
  version: 1,
  schema: aiSchema,
  defaults: () => ({ provider: null, models: {} }),
});

const count = z.number().int().nonnegative();
const aiDeviceSchema = z.object({
  /** 보내는 내용에 동의한 제공자. 키를 지우면 뺀다 */
  consent: z.array(aiProvider).max(10),
  /** 마지막으로 물어본 육성에서 물은 횟수와 쓴 토큰 수 */
  usage: z
    .object({
      session: z.string().max(60),
      asks: count,
      input: count,
      cached: count,
      output: count,
    })
    .nullable(),
});
export type AiDevice = z.infer<typeof aiDeviceSchema>;

/** 이 기기의 동의와 쓴 양. 키와 함께 다른 기기로 옮기지 않는다: 백업에 넣지 않는다 */
export const aiDeviceStore = defineStore<AiDevice>({
  name: 'training.aiDevice',
  version: 1,
  schema: aiDeviceSchema,
  defaults: () => ({ consent: [], usage: null }),
});

/** 익힌 얼굴의 수. 서포트의 인물은 백몇십이고, 서명 하나가 2KB쯤이다 */
export const KNOWN_FACES_MAX = 200;
const signature = z.string().min(1).max(8000);
const knownFaceList = z
  .array(z.object({ face: signature, people: z.array(z.string().max(40)).min(1).max(6) }))
  .max(KNOWN_FACES_MAX);
const knownFacesSchema = z.object({
  known: knownFaceList,
  last: z
    .object({
      session: z.string().max(60),
      deck: z.array(z.string().max(40)).length(6),
      added: z.array(signature).max(KNOWN_FACES_MAX),
      was: knownFaceList,
    })
    .nullish(),
});
export interface KnownFaces {
  known: readonly KnownFace[];
  /** 마지막으로 익힌 육성이 바꾼 것: 새로 더한 얼굴과, 고치거나 버린 얼굴의 앞 모습. 그 덱을 잘못 읽었으면 되돌린다 */
  last?:
    | {
        session: string;
        deck: readonly string[];
        added: readonly string[];
        was: readonly KnownFace[];
      }
    | null
    | undefined;
}
export const facesStore = defineStore<KnownFaces>({
  name: 'training.faces',
  version: 1,
  schema: knownFacesSchema,
  defaults: () => ({ known: [] }),
});

const runFacesSchema = z.object({
  session: z.string().max(60).nullable(),
  faces: z
    .array(
      z.object({
        face: signature,
        seen: z
          .array(
            z.object({
              turn: z.number().int(),
              visit: z.string().max(200),
              stat: z.enum(STAT_KEYS),
              type: z.enum(['speed', 'stamina', 'power', 'guts', 'wit', 'friend', 'group']),
            }),
          )
          .max(2000),
      }),
    )
    .max(50),
});
/** 지금 육성 하나의 것만 둔다. 끝나면 비운다 */
export interface RunFaces {
  session: string | null;
  faces: readonly RunFace[];
}
export const runFacesStore = defineStore<RunFaces>({
  name: 'training.runFaces',
  version: 1,
  schema: runFacesSchema,
  defaults: () => ({ session: null, faces: [] }),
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
