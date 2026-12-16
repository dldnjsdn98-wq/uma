import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { assetUrl } from '@uma/assets';
import { evaluateTree, type EvaluateContext } from '@uma/domain/lineage';
import { toIndividualSource } from '@uma/domain/lineage-search';
import type { FactorCatalog } from '@uma/domain/factors';
import type { FeaturePageProps } from '@uma/schema';
import { ASSET_BASE, navigate, todayKst } from '@uma/runtime';
import { Badge, Button, EmptyState, ImageCard, PageHeader, Segmented, Skeleton } from '@uma/ui';
import { listedCards, ownership } from '@uma/feature-collection/selectors';
import { factorIndividuals } from '@uma/feature-factors/selectors';
import { activeGoalProfile, goalProfileStatus } from '@uma/feature-goal/selectors';
import { includeUnreleased } from '@uma/feature-shell/selectors';
import { forgetOriginal, plannerState, rememberOriginal, setSettings } from './actions.ts';
import { Advanced } from './Advanced.tsx';
import type { PlannerCtx } from './context.ts';
import { loadFactorCatalog, loadPlannerData, type PlannerData } from './data.ts';
import { ImageDialog } from './ImageDialog.tsx';
import { apt, m } from './messages.ts';
import { buildRequest, raceFromProfile, requestSignature, resolveInputs } from './model.ts';
import { NodeDrawer } from './NodeDrawer.tsx';
import { RecommendDialog } from './RecommendDialog.tsx';
import { RentalDialog } from './RentalDialog.tsx';
import { Results } from './Results.tsx';
import {
  abandonSearch,
  cancelSearch,
  preview,
  search,
  startSearch,
  watchSignature,
  workerInput,
} from './search.ts';
import { SlotsDialog } from './SlotsDialog.tsx';
import { TreeWorkspace } from './Tree.tsx';
import type { PlannerSettings } from './store.ts';
import './planner.css';

function usePlannerData() {
  const [state, setState] = useState<{ data?: PlannerData; error?: unknown }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    loadPlannerData().then(
      (data) => alive && setState({ data }),
      (error: unknown) => alive && setState({ error }),
    );
    return () => {
      alive = false;
    };
  }, [attempt]);
  return { ...state, retry: () => (setState({}), setAttempt((n) => n + 1)) };
}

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

type Dialogs = 'image' | 'slots' | 'rentals' | null;

export default function PlannerPage(_: FeaturePageProps) {
  const { data, error, retry } = usePlannerData();
  const profile = activeGoalProfile.value;
  const goalStatus = goalProfileStatus.value;
  const state = plannerState.value.value;
  const owned = ownership.all();
  const includeUpcoming = includeUnreleased.value;
  const today = todayKst.value;
  const list = factorIndividuals.list.value;
  const wantCatalog = state.settings.useIndividuals && list.length > 0;
  const fcat = useFactorCatalog(wantCatalog);
  const shown = preview.value;
  const [node, setNode] = useState<number | null>(null);
  const [recommend, setRecommend] = useState<number | null>(null);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const requestRef = useRef('');

  const cards = useMemo(
    () => (data ? listedCards(data.catalog, { includeUpcoming, today }) : []),
    [data, includeUpcoming, today],
  );
  const individuals = useMemo(
    () =>
      fcat
        ? list.flatMap((i) => toIndividualSource(i, fcat) ?? [])
        : list.flatMap((i) => toIndividualSource(i, null) ?? []),
    [list, fcat],
  );

  const ctx = useMemo<PlannerCtx | null>(() => {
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
    const withRunner =
      inputs.runner && !state.draft[0]?.cardId
        ? state.draft.map((n) => (n.index === 0 ? { ...n, cardId: inputs.runner!.id } : n))
        : state.draft;
    const draft = shown ?? withRunner;
    const indMap = new Map(individuals.map((x) => [x.id, x]));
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
      affinity: data.affinity,
      evalCtx,
      evaluation: evaluateTree(draft, evalCtx),
      draft,
      editDraft: withRunner,
      previewing: !!shown,
      worker: workerInput(cards, data.version),
    };
  }, [data, state, profile, owned.cards, cards, individuals, shown]);

  // 미리 보기와 무관하게 저장 초안 기준(탐색 중 서명이 바뀌지 않게)
  const request = useMemo(() => {
    if (!ctx) return null;
    const ownedIds = ctx.cards.filter((c) => ctx.isOwned(c.id)).map((c) => c.id);
    return buildRequest(
      ctx.inputs,
      { ...ctx.state, draft: ctx.editDraft },
      ownedIds,
      ctx.individuals,
    );
  }, [ctx?.inputs, ctx?.editDraft, ctx?.state, ctx?.individuals, ctx?.cards]);
  requestRef.current = useMemo(() => requestSignature(request), [request]);
  // 화면을 떠나면 탐색을 멈추고 결과를 저장 초안에 반영하지 않는다
  useEffect(() => {
    const unwatch = watchSignature(() => requestRef.current);
    return () => {
      unwatch();
      abandonSearch();
    };
  }, []);
  // 처음 입력으로 복귀: 화면을 열고 저장 상태를 읽은 시점을 기억한다
  const loaded = plannerState.loaded.value;
  useEffect(() => {
    if (loaded) rememberOriginal();
  }, [loaded]);
  useEffect(() => forgetOriginal, []);

  const header = (actions?: preact.ComponentChildren) => (
    <PageHeader title={m.title} actions={actions} />
  );
  if (error)
    return (
      <>
        {header()}
        <EmptyState
          icon="warning"
          title={m.loadFailed}
          action={<Button onClick={retry}>{m.retry}</Button>}
        />
      </>
    );
  if (!ctx || !plannerState.loaded.value || goalStatus === 'loading')
    return (
      <>
        {header()}
        <div aria-busy="true" aria-label={m.loading}>
          <Skeleton lines={8} />
        </div>
      </>
    );

  const s = search.value;
  const running = !!s?.running;
  const runner = ctx.inputs.runner;
  const start = () =>
    request &&
    void startSearch(ctx.data, request, {
      mode: ctx.state.settings.mode,
      budgetMs: ctx.state.settings.budgetMs,
      worker: ctx.worker,
    });
  const race = ctx.inputs.race;
  const goalRace = raceFromProfile(profile);

  return (
    <>
      {header(
        running ? (
          <Button icon="close" onClick={cancelSearch}>
            {m.actions.cancel}
          </Button>
        ) : (
          <Button
            variant="primary"
            icon="tree"
            disabled={!request || !!ctx.inputs.requiredError}
            onClick={start}
          >
            {m.actions.design}
          </Button>
        ),
      )}
      <div class="pln-stack">
        {!runner ? (
          <EmptyState
            icon="target"
            title={m.noRunner}
            action={
              goalStatus === 'none' ? (
                <Button variant="primary" onClick={() => navigate('/goal')}>
                  {m.setGoal}
                </Button>
              ) : (
                <Button onClick={() => setNode(0)}>{m.pickRunner}</Button>
              )
            }
          />
        ) : (
          <div class="pln-row">
            <ImageCard
              size={48}
              src={assetUrl('cards', runner.id, 48, ASSET_BASE)}
              alt={runner.display.label}
              owned={ctx.isOwned(runner.id)}
            />
            <div class="pln-section">
              <strong>{runner.display.label}</strong>
              <span class="pln-row">
                <Badge tone="neutral">
                  {m.surfaces[race.surface]} {race.distance}m {m.paces[race.pace]}
                </Badge>
                <Badge tone="neutral">
                  {m.summary.output} {apt(ctx.inputs.output)} 3★
                </Badge>
                {profile && !ctx.state.settings.race && (
                  <Badge tone="accent">{profile.race.name}</Badge>
                )}
                {ctx.inputs.requiredError && (
                  <Badge tone="danger" icon="warning">
                    {m.failure(ctx.inputs.requiredError)}
                  </Badge>
                )}
              </span>
            </div>
            <div class="pln-row pln-row--end">
              <Segmented
                label={m.summary.preset}
                value={ctx.state.settings.preset}
                onChange={(v) => void setSettings({ preset: v as PlannerSettings['preset'] })}
                items={(['affinity', 'skill', 'balanced', 'custom'] as const).map((v) => ({
                  value: v,
                  label: m.presets[v],
                }))}
              />
            </div>
          </div>
        )}
        <Advanced
          ctx={ctx}
          hasGoal={!!profile}
          goalRace={goalRace}
          onRentals={() => setDialog('rentals')}
        />
        <Results ctx={ctx} />
        <TreeWorkspace
          ctx={ctx}
          onOpen={setNode}
          onImage={() => setDialog('image')}
          onSlots={() => setDialog('slots')}
        />
      </div>
      <NodeDrawer
        ctx={ctx}
        index={node}
        onClose={() => setNode(null)}
        onRecommend={(i) => (setNode(null), setRecommend(i))}
      />
      <RecommendDialog
        ctx={ctx}
        index={recommend}
        request={request}
        onClose={() => setRecommend(null)}
      />
      <ImageDialog ctx={ctx} open={dialog === 'image'} onClose={() => setDialog(null)} />
      <SlotsDialog ctx={ctx} open={dialog === 'slots'} onClose={() => setDialog(null)} />
      <RentalDialog ctx={ctx} open={dialog === 'rentals'} onClose={() => setDialog(null)} />
    </>
  );
}
