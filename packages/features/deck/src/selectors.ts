/**
 * 인자작 덱 기능이 공개하는 읽기 전용 값(다른 기능은 `@uma/feature-deck/selectors`만 import).
 * 덱을 바꾸려면 intent `deck.designFor`를 보낸다. 추천은 여기서 계산하지 않고, 덱 화면에 마지막으로 보인 6장만 준다.
 */
import { computed } from '@preact/signals';
import { ownership } from '@uma/feature-collection/selectors';
import { activeGoalProfile, goalList, goalProfileStatus } from '@uma/feature-goal/selectors';
import { includeUnreleased } from '@uma/feature-shell/selectors';
import { requiredSkills, skillBookmarks } from '@uma/feature-skills/selectors';
import { persisted } from '@uma/runtime';
import { deckBase, loadDeckBase } from './data.ts';
import { skippedByMain, skipsMain } from './main-skills.ts';
import { designKey, shownDeck } from './shown.ts';
import { deckStore, type DeckEventChoice, type DeckState, type ShownDeck } from './store.ts';

export type { DeckEventChoice };

export interface DeckSelection {
  /** 인자작 대상 육성 카드(가계도가 넘긴 계획이 있으면 그 카드, 없으면 null) */
  trainee: string | null;
  /** 본육성 덱 6칸(5 = 대여, 빈 칸 null) */
  mainDeck: readonly (string | null)[];
  /**
   * 지금 목표에서 [이 덱 쓰기]로 고른 6칸(5 = 대여). 고르지 않았으면 덱 화면에 마지막으로 보인 추천(고정 포함)이고,
   * 그 뒤 목표·보유·고정 등이 바뀌었거나 덱 화면을 연 적이 없으면 직접 고정한 칸만
   */
  factorDeck: readonly (string | null)[];
  /** factorDeck의 카드에서 고를 이벤트 선택지: 직접 정한 것(DECK-14)과 추천이 정한 것. 없으면 빈 목록 */
  eventChoices: readonly DeckEventChoice[];
}

/** 저장값 → 공개 모양(순수). shown은 고른 덱이나 아직 맞는 '화면에 보인 덱'(없으면 고정 칸). eventChoices가 없는 v2 모양도 받는다 */
export const deckSelectionOf = (
  s: Omit<DeckState, 'eventChoices' | 'factorExcluded' | 'chosen' | 'skipMain'> &
    Partial<Pick<DeckState, 'eventChoices'>>,
  shown: Pick<ShownDeck, 'slots' | 'eventChoices'> | null = null,
): DeckSelection => ({
  trainee: s.plan?.cardId ?? s.trainee,
  mainDeck: [...s.mainDeck],
  factorDeck: [...(shown?.slots ?? s.locked)],
  eventChoices: shown?.eventChoices ?? s.eventChoices ?? [],
});

const state = persisted(deckStore);

/** 지금 목표에서 고른 덱 */
const chosenDeck = computed(() => {
  const goalId = goalList.value.find((g) => g.active)?.id;
  return (goalId && state.value.value.chosen[goalId]) || null;
});

/** 화면에 보인 덱이 지금 입력으로 만든 것이면 그 덱. 목표를 계산하는 중이면 아직 모르므로 null */
const freshShown = computed(() => {
  const shown = shownDeck.value.value;
  const profile = activeGoalProfile.value;
  if (!shown.key || !profile || goalProfileStatus.value !== 'ready') return null;
  const now = designKey({
    state: state.value.value,
    profile,
    ssr: ownership.all().ssr,
    includeUpcoming: includeUnreleased.value,
    skillRequired: requiredSkills.value,
    skillBookmarks: skillBookmarks.value,
  });
  return now === shown.key ? shown : null;
});

/** 저장된 덱 선택(T15 육성 도우미가 "덱에서 불러오기"에 쓴다). 저장소를 읽기 전에는 null */
export const deckSelection = computed<DeckSelection | null>(() =>
  state.loaded.value
    ? deckSelectionOf(state.value.value, chosenDeck.value ?? freshShown.value)
    : null,
);

/**
 * 지금 목표에서 [이 덱 쓰기]로 인자작 덱을 골랐는지(T30 홈). `deckSelection.factorDeck`은 고르지 않아도 화면에 보인 추천을 주므로
 * 이것으로 가린다. 지금 쓸 수 없는 카드가 있어도 고른 것이다. 저장소를 읽기 전에는 null
 */
export const factorDeckChosen = computed<boolean | null>(() =>
  state.loaded.value ? chosenDeck.value !== null : null,
);

export interface FactorExcluded {
  /** 지금 목표. intent `deck.setFactorExcluded`에 그대로 넘긴다 */
  goalId: string;
  /** 이 목표의 인자작 덱에서 뺀 스킬 */
  skillIds: ReadonlySet<string>;
}

/**
 * 지금 목표의 인자작 덱에서 뺀 스킬(FAC-12). 목표를 바꾸면 따라 바뀐다.
 * 저장소를 읽기 전이거나 목표가 없으면 null
 */
export const factorExcluded = computed<FactorExcluded | null>(() => {
  const goalId = goalList.value.find((g) => g.active)?.id;
  if (!state.loaded.value || !goalId) return null;
  return { goalId, skillIds: new Set(state.value.value.factorExcluded[goalId]) };
});

/**
 * 지금 목표에서 본육성(본육성 덱 + 최종 주자)으로 얻을 수 있어 인자작 덱의 대상에서 뺀 스킬(같은 계열 포함, DECK-06).
 * 덱에서 직접 넣은 필수와 가계도 계획의 목표 스킬은 들어 있지 않다. 덱 화면을 열지 않아도 자료를 스스로 읽는다.
 * 빼지 않는 설정(스위치 끔, 빈 본육성 덱, 고정 가중치)이거나, 목표가 없거나, 자료를 아직 못 읽었으면 null
 */
export const skillsFromMain = computed<ReadonlySet<string> | null>(() => {
  const now = state.value.value;
  if (!state.loaded.value || !skipsMain(now)) return null;
  const profile = activeGoalProfile.value;
  const data = deckBase.value;
  if (!profile) return null;
  if (!data) {
    // 끝나면 deckBase가 바뀌어 다시 계산한다. 실패하면 다음에 계산할 때 다시 읽는다
    loadDeckBase().catch(() => undefined);
    return null;
  }
  return skippedByMain({ data, profile, state: now });
});
