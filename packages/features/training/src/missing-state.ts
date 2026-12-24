/** 못 받은 힌트(TRN-14). 오버레이·버블의 목록과 추천(TRN-13)이 같은 것을 쓴다 */
import { computed } from '@preact/signals';
import { isFactorRun, missingHints, type MissingHint } from '@uma/domain/training';
import { deckSelection, factorExcluded } from '@uma/feature-deck/selectors';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { catalog, deckEvents, tiers } from './data.ts';
import { gradeOf } from './model.ts';
import { activeId, state } from './state.ts';

/** 인자작에서 뺀 스킬은 지금 육성이 인자작일 때만 뺀다: 본육성에서는 오히려 필요하다 */
export const missingRaw = computed<MissingHint[]>(() => {
  const s = state.value;
  const [view, index, profile] = [catalog.value, tiers.value, activeGoalProfile.value];
  if (!activeId.value || !view || !index) return [];
  const excluded = isFactorRun(s, deckSelection.value) ? factorExcluded.value?.skillIds : null;
  return missingHints({
    state: s,
    support: (id) => view.support(id),
    card: (id) => view.card(id),
    events: deckEvents.value?.index ?? null,
    skills: index,
    gradeOf: (id) => gradeOf(profile, id),
    ...(excluded ? { excluded } : {}),
  });
});
