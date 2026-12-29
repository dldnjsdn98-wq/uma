/** 못 받은 힌트(TRN-14). 오버레이·버블의 목록과 추천(TRN-13)이 같은 것을 쓴다 */
import { computed } from '@preact/signals';
import { kinOf } from '@uma/domain/factors';
import { isFactorRun, missingHints, type MissingHint } from '@uma/domain/training';
import { deckSelection, factorExcluded, skillsFromMain } from '@uma/feature-deck/selectors';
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

/** 본육성에서 얻는 스킬. 무엇인지는 덱 기능이 정하고(인자작 추천 덱과 같은 규칙), 본육성 중에는 쓰지 않는다(T27) */
export const fromMain = computed(() => (factorRun.value ? skillsFromMain.value : null));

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
