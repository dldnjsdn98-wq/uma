/** UMA ASSIST 요약(B18)에 넣을 값 모으기. 상태를 읽기만 하고, 사용자가 [UMA ASSIST]를 펼쳤을 때만 부른다 */
import {
  assistSummary,
  resolveScenario,
  type AssistAction,
  type AssistSummary,
} from '@uma/domain/training';
import type { TurnChoice } from '@uma/domain/training-advice';
import type { Race } from '@uma/schema/data';
import { scenarioGimmicks } from '@uma/feature-guides/selectors';
import { planNow } from './advice/advice-state.ts';
import { catalog, races, scenarios, skills, tiers } from './data.ts';
import { factorRun, missingRaw } from './missing-state.ts';
import { gimmickNow } from './overlay-state.ts';
import { ptSpent, state } from './state.ts';

/** 추천에서 행동만 남긴다. 이유와 견준 값은 넣지 않는다. 출주표의 id는 저장된 값이라 자료에 있는 레이스일 때만 적는다 */
export function assistAction(
  c: TurnChoice | null,
  known: readonly Pick<Race, 'id' | 'nameKo'>[],
): AssistAction | null {
  if (!c) return null;
  switch (c.kind) {
    case 'training':
      return { kind: 'training', stat: c.facts.stat };
    case 'press':
      return { kind: 'press', stats: c.stats };
    case 'race': {
      if (c.why !== 'entry') return { kind: 'race', entry: false, raceId: null, races: c.names };
      const race = known.find((r) => r.id === c.raceId);
      return {
        kind: 'race',
        entry: true,
        raceId: race?.id ?? null,
        races: race ? [race.nameKo] : [],
      };
    }
    default:
      return { kind: c.kind };
  }
}

export function readAssist(): AssistSummary {
  const s = state.value;
  const cards = s.deck.supports.filter((id) => id != null);
  const scenario = resolveScenario(s.deck.scenario, scenarios.value);
  const plan = planNow.value;
  // 카드와 스킬 자료가 없거나 덱을 모르면 남은 힌트가 없는 것이 아니라 모르는 것이다
  const hintsKnown = cards.length > 0 && catalog.value && tiers.value && skills.value;
  const all = scenarioGimmicks.value;
  const shown = new Set(gimmickNow.value.map((g) => g.key));
  return assistSummary({
    state: s,
    scenario,
    factorRun: factorRun.value,
    supportTypes: cards.map((id) => catalog.value?.support(id)?.type ?? null),
    ptSpent: ptSpent.value,
    advice: plan && {
      pick: assistAction(plan.pick, races.value),
      alt: assistAction(plan.alt, races.value),
    },
    hints: hintsKnown
      ? missingRaw.value
          .filter((h) => !h.gone)
          // 사전에 없는 id는 저장된 값 그대로라 적지 않는다
          .flatMap(({ skillId, grade }) => {
            const name = skills.value?.byId(skillId)?.name;
            return name ? [{ id: skillId, name, grade }] : [];
          })
      : null,
    gimmicks: all && scenario ? all.filter((g) => shown.has(g.key)) : null,
  });
}
