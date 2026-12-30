import { z } from 'zod';
import { defineStore } from '@uma/storage';

const Id = z.string().regex(/^\d+$/);
const Slot = Id.nullable();

/** 덱에서 정한 이벤트 선택지 하나(DECK-14). 카드·이벤트마다 하나만 둔다 */
const eventChoiceSchema = z.object({
  cardId: Id,
  /** 서포트 이벤트 id(`@uma/schema/data` TrainingEvent.id) */
  eventId: z.string().min(1),
  /** 고를 선택지(EventChoice.index, 0부터) */
  choiceIndex: z.number().int().nonnegative(),
  /** 이 선택지로 챙기는 스킬. 연속 이벤트를 잇기만 하는 선택지면 빈 목록 */
  skillIds: z.array(Id),
  /** 고르지 않아도 나오는 자동·조건 단계(D66). 없으면 사용자가 고르는 선택지다 */
  auto: z.boolean().optional(),
});
export type DeckEventChoice = z.infer<typeof eventChoiceSchema>;

/**
 * 인자작 덱 설정(store: deck.state, v6). 추천 결과는 저장하지 않고 다시 계산한다.
 * - trainee: 인자작 대상 육성 카드. plan은 가계도가 deck.designFor로 넘긴 계획(목표 스킬 포함)
 * - locked: 인자작 덱에서 직접 고정한 카드(칸 0~5, 5 = 대여). 나머지는 자동 설계로 채운다
 * - mainDeck: 본육성 덱 6장(5 = 대여)
 * - required·bookmarked·excluded: 덱 계산에서만 쓰는 덮어쓰기(스킬 도감의 필수·북마크와 합친다)
 *   excluded는 모든 목표에 걸린다. 새로 넣는 곳은 없고 예전 값만 존중한다
 * - factorExcluded: 목표 id → 그 목표의 인자작 덱에서만 뺄 스킬(v4, FAC-12). 지워진 목표의 것은 바꿀 때 정리한다
 * - chosen: 목표 id → [이 덱 쓰기]로 고른 덱(v5). locked와 따로 둔다: 고정하면 다른 추천이 나오지 않는다.
 *   eventChoices는 그 덱의 카드에서 고를 선택지. 고정·대상이 바뀌어 맞지 않으면 저장할 때 지운다
 * - eventChoices: 고정한 카드에서 고를 이벤트 선택지(v3). 고정이 풀린 카드의 것은 저장할 때 지운다
 * - shrewd: 육성 중 '수완가'(스킬 Pt 10% 할인)를 가정할지(v2)
 * - skipMain: 본육성에서 얻을 수 있는 스킬을 인자작 덱의 대상에서 뺄지(v6). 본육성 덱이 비었으면 하는 일이 없다
 */
export const deckStateSchema = z.object({
  trainee: Id.nullable(),
  plan: z.object({ cardId: Id, targetSkills: z.array(Id) }).nullable(),
  basis: z.enum(['mine', 'max']),
  weighting: z.enum(['goal', 'fixed']),
  includeLowerRarity: z.boolean(),
  weights: z.object({
    skill: z.number().min(0).max(100),
    hint: z.number().min(0).max(100),
    pt: z.number().min(0).max(100),
    training: z.number().min(0).max(100),
  }),
  locked: z.array(Slot).length(6),
  mainDeck: z.array(Slot).length(6),
  required: z.array(Id),
  bookmarked: z.array(Id),
  excluded: z.array(Id),
  shrewd: z.boolean(),
  skipMain: z.boolean(),
  eventChoices: z.array(eventChoiceSchema),
  factorExcluded: z.record(z.string().min(1), z.array(Id)),
  chosen: z.record(
    z.string().min(1),
    z.object({ slots: z.array(Slot).length(6), eventChoices: z.array(eventChoiceSchema) }),
  ),
});
export type DeckState = z.infer<typeof deckStateSchema>;
export type ChosenDeck = DeckState['chosen'][string];

/** 대여 칸(6번). 나머지 칸은 보유 카드만 */
export const RENTAL_SLOT = 5;
export const EMPTY_SLOTS: readonly (string | null)[] = [null, null, null, null, null, null];

export const DEFAULT_DECK_STATE: DeckState = {
  trainee: null,
  plan: null,
  basis: 'mine',
  weighting: 'goal',
  includeLowerRarity: false,
  weights: { skill: 40, hint: 20, pt: 25, training: 15 },
  locked: [...EMPTY_SLOTS],
  mainDeck: [...EMPTY_SLOTS],
  required: [],
  bookmarked: [],
  excluded: [],
  shrewd: false,
  skipMain: true,
  eventChoices: [],
  factorExcluded: {},
  chosen: {},
};

/** 지금 인자작 대상(가계도 계획이 우선) */
export const traineeId = (s: Pick<DeckState, 'plan' | 'trainee'>): string | null =>
  s.plan?.cardId ?? s.trainee;

export const deckStore = defineStore<DeckState>({
  name: 'deck.state',
  version: 6,
  schema: deckStateSchema,
  defaults: () => structuredClone(DEFAULT_DECK_STATE),
  migrations: {
    // v2: 수완가 토글 추가(기본 꺼짐)
    2: (prev) => ({ ...(prev as object), shrewd: false }),
    // v3: 이벤트 선택지 추가(정한 것 없음)
    3: (prev) => ({ ...(prev as object), eventChoices: [] }),
    // v4: 목표별로 인자작에서 뺄 스킬 추가(뺀 것 없음)
    4: (prev) => ({ ...(prev as object), factorExcluded: {} }),
    // v5: 목표별로 고른 덱 추가(고른 것 없음)
    5: (prev) => ({ ...(prev as object), chosen: {} }),
    // v6: 본육성에서 얻는 스킬 빼기 추가(기본 켜짐)
    6: (prev) => ({ ...(prev as object), skipMain: true }),
  },
});

/**
 * 화면에 마지막으로 보인 인자작 덱 6장(store: deck.shown, v2). 육성 도우미가 추천을 다시 계산하지 않고 불러오게 둔다.
 * 설정이 아니라 다시 만들 수 있는 값이라 백업에 넣지 않는다.
 */
export const shownDeckSchema = z.object({
  /** 이 덱을 만든 입력(shown.ts의 designKey). 지금 입력과 다르면 낡은 덱이다 */
  key: z.string(),
  slots: z.array(Slot).length(6),
  /** 이 덱에서 고를 이벤트 선택지(v2). null이면 v1에서 남긴 덱이라 모른다 */
  eventChoices: z.array(eventChoiceSchema).nullable(),
});
export type ShownDeck = z.infer<typeof shownDeckSchema>;

export const shownDeckStore = defineStore<ShownDeck>({
  name: 'deck.shown',
  version: 2,
  schema: shownDeckSchema,
  defaults: () => ({ key: '', slots: [...EMPTY_SLOTS], eventChoices: null }),
  migrations: { 2: (prev) => ({ ...(prev as object), eventChoices: null }) },
});

/** 이 목표에서 사용자가 뺀 스킬(누른 것만): 그 목표에서 뺀 것 + 예전의 전역 제외 */
export const excludedFor = (
  state: Pick<DeckState, 'excluded' | 'factorExcluded'>,
  goalId: string,
): string[] => [...new Set([...state.excluded, ...(state.factorExcluded[goalId] ?? [])])];

/** 목록에 id를 넣거나 뺀다(순서 유지, 중복 없음) */
export function toggleId(list: readonly string[], id: string, on: boolean): string[] {
  const rest = list.filter((x) => x !== id);
  return on ? [...rest, id] : rest;
}

/** 칸 하나를 바꾼 새 배열. 같은 카드가 다른 칸에 있으면 그 칸은 비운다 */
export function setSlot(
  slots: readonly (string | null)[],
  index: number,
  id: string | null,
): (string | null)[] {
  return slots.map((s, i) => (i === index ? id : id != null && s === id ? null : s));
}
