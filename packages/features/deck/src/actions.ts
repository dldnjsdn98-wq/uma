/**
 * 저장 상태 바꾸기와 intent 처리. 화면과 intent가 같은 함수를 쓴다.
 */
import { effect } from '@preact/signals';
import { IntentError } from '@uma/core';
import type { IntentPayload } from '@uma/schema';
import { goalList } from '@uma/feature-goal/selectors';
import { navigate, persisted } from '@uma/runtime';
import { toast } from '@uma/ui';
import { m } from './messages.ts';
import { deckTab } from './view.ts';
import {
  EMPTY_SLOTS,
  deckStore,
  toggleId,
  traineeId,
  type ChosenDeck,
  type DeckState,
} from './store.ts';

export const deckState = persisted(deckStore);

/** 저장 상태를 바꾼다. 저장하지 못하면 오류를 낸다 */
export function updateDeck(patch: Partial<DeckState> | ((s: DeckState) => Partial<DeckState>)) {
  return deckState.update((cur) => {
    const next = { ...cur, ...(typeof patch === 'function' ? patch(cur) : patch) };
    // 고른 덱보다 나중에 대상이나 고정을 바꿨으면 그쪽을 따른다. 고정은 이번에 바뀐 칸만 본다:
    // 고정한 카드가 못 들어간 덱도 고를 수 있다(R·SR 제외, 대상과 같은 캐릭터 등)
    const fits = (deck: ChosenDeck) =>
      next.locked.every((id, i) => id === null || id === cur.locked[i] || deck.slots[i] === id);
    const chosen =
      traineeId(next) !== traineeId(cur)
        ? {}
        : Object.fromEntries(Object.entries(next.chosen).filter(([, deck]) => fits(deck)));
    // 고정이 풀린 카드의 이벤트 선택지는 남기지 않는다(나중에 다시 고정해도 정하지 않은 상태로)
    return {
      ...next,
      chosen,
      eventChoices: next.eventChoices.filter((c) => next.locked.includes(c.cardId)),
    };
  });
}

/** 실패만 알린다. 저장했으면 true */
const reported = (saving: Promise<unknown>) =>
  saving.then(
    () => true,
    () => {
      toast.error(m.saveFailed);
      return false;
    },
  );

/** 화면에서 저장 */
export const save = (patch: Parameters<typeof updateDeck>[0]) => reported(updateDeck(patch));

/** 되돌리기: 앞의 값을 거르지 않고 그대로 저장한다. `updateDeck`은 고정이 바뀐 것으로 보고 고른 덱을 지운다(D451) */
export const restoreDeck = (before: Partial<DeckState>) =>
  reported(deckState.update((cur) => ({ ...cur, ...before })));

/** 필수 켜고 끄기. 끌 때는 가계도 계획의 목표 스킬에서도 뺀다(남으면 필수가 풀리지 않는다, D268) */
export const setRequired = (skillId: string, on: boolean) =>
  save(({ required, plan }) => ({
    required: toggleId(required, skillId, on),
    plan:
      plan && !on ? { ...plan, targetSkills: toggleId(plan.targetSkills, skillId, false) } : plan,
  }));

/** 가계도가 넘긴 계획 적용: 인자작 대상과 목표 스킬. 직접 고정한 카드는 비운다 */
function applyPlan(cardId: string, targetSkills: readonly string[] = []) {
  return updateDeck({
    trainee: cardId,
    plan: { cardId, targetSkills: [...new Set(targetSkills)] },
    locked: [...EMPTY_SLOTS],
    chosen: {},
  });
}

/**
 * 본육성 덱 제안(deck.designFor의 mainDeck, GDE-03)을 지금 덱에 적용할지: 본육성 덱이 비어 있을 때만.
 * 칸 수가 6이 아니거나 숫자 id가 아닌 값이 있으면 적용하지 않는다.
 */
export function mainDeckFromIntent(
  current: readonly (string | null)[],
  proposed: readonly (string | null)[] | undefined,
): (string | null)[] | null {
  if (!proposed || proposed.length !== EMPTY_SLOTS.length) return null;
  if (current.some((x) => x != null)) return null;
  if (!proposed.every((x) => x == null || /^\d+$/.test(x))) return null;
  if (proposed.every((x) => x == null)) return null;
  return [...proposed];
}

/** intent `deck.designFor`(받는 쪽). 계획을 적용하고 인자작 덱 화면으로 옮긴다 */
export async function handleDesignFor(payload: IntentPayload<'deck.designFor'>): Promise<void> {
  await deckState.reload();
  await applyPlan(payload.cardId, payload.targetSkills ?? []);
  const main = mainDeckFromIntent(deckState.value.value.mainDeck, payload.mainDeck);
  if (main) {
    await updateDeck({ mainDeck: main });
    toast.success(m.mainDeckApplied);
  }
  deckTab.value = 'factor';
  navigate('/deck');
}

/** 이번 실행에서 본 목표. 지운 목표는 앱을 끌 때까지 되돌릴 수 있으므로 그동안 목록을 남긴다(D261) */
const seenGoals = new Set<string>();
export const watchGoals = () =>
  effect(() => {
    for (const g of goalList.value) seenGoals.add(g.id);
  });

/** 목표마다 두는 값에서 예전 실행에서 지운 목표의 것을 뺀다 */
function pruneGoals<T>(all: Record<string, T>, goalId: string): Record<string, T> {
  const keep = new Set([...seenGoals, goalId]);
  return Object.fromEntries(Object.entries(all).filter(([id]) => keep.has(id)));
}

/** 한 목표의 고른 덱을 바꾼다. null이면 추천을 쓴다 */
export function withChosen(
  all: DeckState['chosen'],
  goalId: string,
  deck: ChosenDeck | null,
): DeckState['chosen'] {
  const { [goalId]: _, ...rest } = pruneGoals(all, goalId);
  return deck ? { ...rest, [goalId]: deck } : rest;
}

/** 한 목표의 인자작 덱에서 뺄 스킬 목록을 바꾼다. 빈 목록과 예전 실행에서 지운 목표의 목록은 남기지 않는다 */
export function withFactorExcluded(
  all: DeckState['factorExcluded'],
  goalId: string,
  skillIds: readonly string[],
): DeckState['factorExcluded'] {
  const next = pruneGoals({ ...all, [goalId]: [...skillIds] }, goalId);
  return Object.fromEntries(Object.entries(next).filter(([, list]) => list.length > 0));
}

/** intent `deck.setFactorExcluded`(받는 쪽, FAC-12). 화면은 옮기지 않는다 */
export async function handleSetFactorExcluded({
  goalId,
  skillId,
  excluded,
}: IntentPayload<'deck.setFactorExcluded'>): Promise<void> {
  const fail = (why: string) => new IntentError(why, 'deck.setFactorExcluded');
  if (!/^\d+$/.test(skillId)) throw fail(`잘못된 스킬 id: ${skillId}`);
  if (!goalList.value.some((g) => g.id === goalId)) throw fail(`없는 목표: ${goalId}`);
  if (!deckState.loaded.value) await deckState.reload();
  const list = deckState.value.value.factorExcluded[goalId] ?? [];
  if (list.includes(skillId) === excluded) return;
  await updateDeck((s) => ({
    factorExcluded: withFactorExcluded(
      s.factorExcluded,
      goalId,
      toggleId(s.factorExcluded[goalId] ?? [], skillId, excluded),
    ),
  }));
}
