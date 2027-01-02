/** 페이지가 쓰는 값 모으기: 데이터·저장 상태·보유·목표 → 화면 문맥과 Worker 요청 */
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { FactorCatalog } from '@uma/domain/factors';
import { evaluateTree, type EvaluateContext } from '@uma/domain/lineage';
import { toIndividualSource } from '@uma/domain/lineage-search';
import { todayKst } from '@uma/runtime';
import type { GoalProfile } from '@uma/schema/goal';
import { listedCards, ownership } from '@uma/feature-collection/selectors';
import { factorIndividuals } from '@uma/feature-factors/selectors';
import { includeUnreleased, krCalibration } from '@uma/feature-shell/selectors';
import type { PlannerRequest } from '@uma/workers/planner';
import { plannerFilters, plannerState } from './actions.ts';
import type { PlannerCtx } from './context.ts';
import { loadFactorCatalog, type PlannerData } from './data.ts';
import { buildRequest, candidateIndividuals, resolveInputs, withRunner } from './model.ts';
import { preview, workerInput } from './search.ts';

function useFactorCatalog(enabled: boolean) {
  const [cat, setCat] = useState<FactorCatalog | null>(null);
  useEffect(() => {
    if (!enabled || cat) return;
    let alive = true;
    loadFactorCatalog().then(
      (c) => alive && setCat(c),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [enabled]);
  return cat;
}

/** 화면 조각들이 함께 쓰는 문맥. 데이터를 읽기 전에는 null */
export function usePlannerCtx(
  data: PlannerData | undefined,
  profile: GoalProfile | null,
): PlannerCtx | null {
  const state = plannerState.value.value;
  const inheritOnlyFilter = plannerFilters.value.value.inheritOnly;
  const owned = ownership.all();
  const includeUpcoming = includeUnreleased.value;
  const today = todayKst.value;
  const list = factorIndividuals.list.value;
  const fcat = useFactorCatalog(state.settings.useIndividuals && list.length > 0);
  const shown = preview.value;

  // listedCards가 안에서 읽는 일정 보정과 보유도 조건에 넣는다(늦게 읽히면 목록이 바뀐다)
  const calibration = krCalibration.value;
  const cards = useMemo(
    () => (data ? listedCards(data.catalog, { includeUpcoming, today }) : []),
    [data, includeUpcoming, today, calibration, owned.cards],
  );
  const individuals = useMemo(
    () => list.flatMap((i) => toIndividualSource(i, fcat) ?? []),
    [list, fcat],
  );

  return useMemo<PlannerCtx | null>(() => {
    if (!data) return null;
    const card = (id: string) => data.catalog.card(id);
    const visible = new Set(cards.map((c) => c.id));
    const hasCard = (id: string) => visible.has(id);
    const isOwned = (id: string) => owned.cards.has(id);
    const inputs = resolveInputs(state, {
      profile,
      card,
      inherited: data.inherited,
      hasCard,
      skillName: data.skillName,
      factorEligible: data.factorEligible,
    });
    // 트리 #0이 비어 있으면 목표(또는 설정)의 주자를 넣는다(저장 초안 기준, 탐색 서명도 이것으로)
    const editDraft = withRunner(state.draft, inputs.runner?.id);
    const draft = shown ?? editDraft;
    const indMap = new Map(individuals.map((x) => [x.id, x]));
    const inheritOnly = new Set(list.filter((x) => x.inheritOnly).map((x) => x.id));
    const isInheritOnly = (id: string) => inheritOnly.has(id);
    const evalCtx: EvaluateContext = {
      card,
      isOwned,
      race: inputs.race,
      individuals: (id) => indMap.get(id),
      base: state.base
        ? { ...state.base, cardAt: (i) => state.draft.find((n) => n.index === i)?.cardId }
        : null,
      required: inputs.required,
    };
    return {
      data,
      state,
      inputs,
      cards,
      card,
      isOwned,
      individuals,
      individual: (id) => indMap.get(id),
      candidates: candidateIndividuals(individuals, state.draft, inheritOnlyFilter, isInheritOnly),
      inheritOnlyFilter,
      isInheritOnly,
      affinity: data.affinity,
      evalCtx,
      evaluation: evaluateTree(draft, evalCtx),
      draft,
      editDraft,
      previewing: !!shown,
      worker: workerInput(cards, data.version),
    };
  }, [data, state, inheritOnlyFilter, profile, owned.cards, cards, individuals, shown]);
}

/** Worker 요청. 미리 보기와 무관하게 저장 초안 기준이다(탐색 중 서명이 바뀌지 않게) */
export function usePlannerRequest(ctx: PlannerCtx | null): PlannerRequest | null {
  return useMemo(() => {
    if (!ctx) return null;
    const ownedIds = ctx.cards.filter((c) => ctx.isOwned(c.id)).map((c) => c.id);
    return buildRequest(
      ctx.inputs,
      { ...ctx.state, draft: ctx.editDraft },
      ownedIds,
      ctx.candidates,
    );
  }, [ctx?.inputs, ctx?.editDraft, ctx?.state, ctx?.candidates, ctx?.cards]);
}
