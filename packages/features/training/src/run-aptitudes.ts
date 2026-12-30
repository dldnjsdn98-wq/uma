/** 이번 육성의 적성(T25). 추천과 출주표 목록이 함께 쓴다. 부모는 사용자가 연결한 인자 개체만 본다(TRN-09) */
import { computed } from '@preact/signals';
import { runAptitudes, type AptitudeEdits, type RunAptitudes } from '@uma/domain/training';
import { factorIndividuals, factorRaisings } from '@uma/feature-factors/selectors';
import { catalog } from './data.ts';
import { state } from './state.ts';

/** 육성마를 모르거나 카드 자료를 못 읽었으면 null */
export function aptitudesFor(
  trainee: string | null,
  links: readonly (string | null)[],
  edits: AptitudeEdits,
): RunAptitudes | null {
  const card = trainee && catalog.value?.card(trainee)?.aptitudes;
  if (!card) return null;
  const factorsOf = (id: string | null | undefined) =>
    (id && factorIndividuals.byId(id)?.factors) || null;
  return runAptitudes(
    card,
    links.map((id) => {
      const factors = factorsOf(id);
      // 조부모는 그 개체를 키운 정보(FAC-12)의 부모다
      return (
        factors && {
          factors,
          parents: (factorRaisings.byId(id!)?.parents ?? []).map(factorsOf),
        }
      );
    }),
    edits,
  );
}

export const aptitudesNow = computed(() =>
  aptitudesFor(state.value.deck.trainee, state.value.parentLinks, state.value.aptitudes),
);
