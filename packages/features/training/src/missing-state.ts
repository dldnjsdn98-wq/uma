/** 못 받은 힌트(TRN-14). 오버레이·버블의 목록과 추천(TRN-13)이 같은 것을 쓴다 */
import { computed } from '@preact/signals';
import { kinOf } from '@uma/domain/factors';
import { isFactorRun, missingHints, type MissingHint } from '@uma/domain/training';
import { deckSelection, factorExcluded } from '@uma/feature-deck/selectors';
import { activeGoalProfile } from '@uma/feature-goal/selectors';
import { catalog, deckEvents, tiers } from './data.ts';
import { gradeOf } from './model.ts';
import { activeId, state } from './state.ts';

/** 지금 육성이 인자작인지(사용자가 정한 목적, 없으면 덱으로 짐작) */
export const factorRun = computed(() => isFactorRun(state.value, deckSelection.value));

/** 인자작에서 뺀 스킬은 지금 육성이 인자작일 때만 뺀다: 본육성에서는 오히려 필요하다 */
const excluded = computed(() =>
  factorRun.value ? (factorExcluded.value?.skillIds ?? null) : null,
);
/** 뺀 스킬과 같은 계열(선택지 추천, TRN-15) */
export const excludedKin = computed<ReadonlySet<string>>(() => {
  const index = tiers.value;
  return new Set([...(excluded.value ?? [])].flatMap((id) => (index ? kinOf(id, index) : [id])));
});

export const missingRaw = computed<MissingHint[]>(() => {
  const s = state.value;
  const [view, index, profile] = [catalog.value, tiers.value, activeGoalProfile.value];
  if (!activeId.value || !view || !index) return [];
  return missingHints({
    state: s,
    support: (id) => view.support(id),
    card: (id) => view.card(id),
    events: deckEvents.value?.index ?? null,
    skills: index,
    gradeOf: (id) => gradeOf(profile, id),
    ...(excluded.value ? { excluded: excluded.value } : {}),
  });
});
