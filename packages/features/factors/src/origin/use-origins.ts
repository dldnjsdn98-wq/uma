import { useEffect, useMemo } from 'preact/hooks';
import type {
  ClassifiedFactor,
  FactorCatalog,
  FactorOrigin,
  OriginRoute,
} from '@uma/domain/factors';
import type { FactorIndividual, FactorRaising } from '@uma/schema/factors';
import type { GoalProfile } from '@uma/schema/goal';
import { deckSelection, factorExcluded } from '@uma/feature-deck/selectors';
import { activeGoalAdjustments, goalProfileStatus } from '@uma/feature-goal/selectors';
import { individuals, raisings } from '../state.ts';
import { loadOriginData, originData } from './data.ts';
import { om } from './messages.ts';
import { holderOf, originsByRow, overlapView, parentsOf, type OverlapView } from './model.ts';

export interface Origins {
  raising: FactorRaising | undefined;
  /** 키운 정보의 부모 개체(지워진 개체는 빠진다) */
  parents: readonly FactorIndividual[];
  /** 줄 id → 출처. 키운 정보가 없거나 데이터를 읽기 전이면 null */
  byRow: ReadonlyMap<string, FactorOrigin> | null;
  /** 데이터·목표·덱을 읽는 중이면 null */
  overlap: OverlapView | null;
  /** 줄의 출처를 한 줄로. 출처를 따지지 않는 인자는 undefined */
  describe(rowId: string): string | undefined;
  routeText(route: OriginRoute): string;
}

const NOTHING: ReadonlySet<string> = new Set();

/** 길 하나의 이름: 카드 이름(힌트), 개체 이름(계승), 시나리오 이름 */
function routeText(route: OriginRoute): string {
  const d = originData.value;
  switch (route.kind) {
    case 'support':
    case 'trainee': {
      const view =
        route.kind === 'support' ? d?.view.support(route.cardId) : d?.view.card(route.cardId);
      return om.route(view?.display.name ?? om.unknownCard, om.via[route.via]);
    }
    case 'scenario':
      return d?.scenarios.find((s) => s.id === route.scenarioId)?.nameKo ?? om.unknownScenario;
    case 'inherit':
      return om.inherited(individuals.value.find((i) => i.id === route.individualId)?.name ?? '');
  }
}

/** 개체 화면의 출처와 겹침(FAC-12). individualId가 null이면(저장 전 개체) 아무것도 읽지 않는다 */
export function useOrigins(
  individualId: string | null,
  rows: readonly ClassifiedFactor[] | null,
  catalog: FactorCatalog | null,
  profile: GoalProfile | null,
): Origins {
  useEffect(() => {
    if (individualId) void loadOriginData();
  }, [individualId]);
  const data = originData.value;
  const all = individuals.value;
  const raising = individualId ? raisings.value?.get(individualId) : undefined;
  const mainDeck = deckSelection.value?.mainDeck;
  // 목표나 덱을 아직 읽는 중이면 '없는 정보'로 적지 않고 기다린다
  const waiting = (!profile && goalProfileStatus.value === 'loading') || !mainDeck;
  const goalId = profile?.goal.id;
  const parents = useMemo(() => parentsOf(raising, all), [raising, all]);
  const holders = useMemo(
    () => (data && catalog ? parents.map((p) => holderOf(p, catalog, data.index)) : []),
    [parents, data, catalog],
  );
  const byRow = useMemo(
    () => (data && rows && raising ? originsByRow(rows, raising, holders, data) : null),
    [data, rows, raising, holders],
  );
  const adjusted = activeGoalAdjustments.value;
  const required = useMemo(
    () => new Set(adjusted?.goalId === goalId ? adjusted?.adjustments.required : []),
    [adjusted, goalId],
  );
  const out = factorExcluded.value;
  const excluded = out && out.goalId === goalId ? out.skillIds : NOTHING;
  const overlap = useMemo(
    () =>
      data && rows && individualId && !waiting
        ? overlapView(rows, profile, mainDeck!, holders, data, { required, excluded })
        : null,
    [data, rows, individualId, waiting, profile, mainDeck, holders, required, excluded],
  );
  return {
    raising,
    parents,
    byRow,
    overlap,
    routeText,
    describe(rowId) {
      const o = byRow?.get(rowId);
      if (!o) return undefined;
      const routes = o.routes.length ? o.routes.map(routeText) : [om.kinds.unknown];
      return [...routes, ...(o.hinted ? [om.hinted] : [])].join(', ');
    },
  };
}
