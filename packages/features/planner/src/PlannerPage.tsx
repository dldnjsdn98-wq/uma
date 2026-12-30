import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { FeaturePageProps } from '@uma/schema';
import { navigate, useLoad } from '@uma/runtime';
import { Button, EmptyState, PageHeader, Skeleton } from '@uma/ui';
import { activeGoalProfile, goalProfileStatus } from '@uma/feature-goal/selectors';
import { canDesignDeck, forgetOriginal, plannerState, rememberOriginal } from './actions.ts';
import { Conditions } from './Conditions.tsx';
import type { PlannerCtx } from './context.ts';
import { loadPlannerData } from './data.ts';
import { headline } from './headline.ts';
import { ImageDialog } from './ImageDialog.tsx';
import { m } from './messages.ts';
import { conditionSignature, emptySlots, raceFromProfile, requestSignature } from './model.ts';
import { NodeDrawer } from './NodeDrawer.tsx';
import { RecommendDialog } from './RecommendDialog.tsx';
import { RentalDialog } from './RentalDialog.tsx';
import { designDeckAt, objectiveOf, planView, treeShows, type PlanView } from './result-model.ts';
import { ResultDetail } from './ResultDetail.tsx';
import { Results } from './Results.tsx';
import { RunnerSummary } from './RunnerSummary.tsx';
import {
  abandonSearch,
  cancelSearch,
  search,
  selectedAlt,
  startSearch,
  watchSignature,
} from './search.ts';
import { SlotsDialog } from './SlotsDialog.tsx';
import { TreeWorkspace } from './Tree.tsx';
import { usePlannerCtx, usePlannerRequest } from './use-planner.ts';
import './planner.css';

type Dialogs = 'image' | 'slots' | 'rentals' | null;

export default function PlannerPage(_: FeaturePageProps) {
  const { data, error, retry } = useLoad(loadPlannerData);
  const profile = activeGoalProfile.value;
  const goalStatus = goalProfileStatus.value;
  const ctx = usePlannerCtx(data, profile);
  const request = usePlannerRequest(ctx);
  const [node, setNode] = useState<number | null>(null);
  const [recommend, setRecommend] = useState<number | null>(null);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const requestRef = useRef('');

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

  const s = search.value;
  const alt = s?.alternatives[Math.min(selectedAlt.value, s.alternatives.length - 1)];
  const objective = useMemo(() => (ctx && alt ? objectiveOf(ctx) : null), [ctx, alt]);
  const plan = useMemo(
    () => (ctx && alt && objective ? planView(ctx, objective, alt) : null),
    [ctx, alt, objective],
  );

  if (error)
    return (
      <>
        <PageHeader title={m.title} />
        <EmptyState
          icon="warning"
          title={m.loadFailed}
          action={<Button onClick={retry}>{m.retry}</Button>}
        />
      </>
    );
  if (!ctx || !loaded || goalStatus === 'loading')
    return (
      <>
        <PageHeader title={m.title} />
        <div aria-busy="true" aria-label={m.loading}>
          <Skeleton lines={8} />
        </div>
      </>
    );

  const runner = ctx.inputs.runner;
  // 끝난 결과는 조건과 트리가 그대로일 때만 제목과 큰 버튼이 말한다
  const current =
    !!s &&
    s.end !== 'changed' &&
    (s.running ||
      (s.conditions === conditionSignature(request) &&
        (!s.alternatives.length ||
          s.alternatives.some((a) => treeShows(ctx, ctx.state.draft, a)))));
  const title = headline({
    runner: runner?.display.name ?? null,
    search: current ? s : null,
    plan:
      alt && plan
        ? { targets: plan.coverage.length, covered: plan.covered, affinity: alt.score.base }
        : null,
    empty: emptySlots(ctx.draft, ctx.evaluation.hidden),
  });

  return (
    <>
      <div class="pln-page">
        <div class="pln-main">
          <PageHeader kind="sentence" title={title} />
          {runner && <RunnerSummary ctx={ctx} runner={runner} profile={profile} />}
          <MainAction
            ctx={ctx}
            request={request}
            plan={current ? plan : null}
            onPickRunner={goalStatus === 'none' ? null : () => setNode(0)}
          />
          {s && (
            <Results
              ctx={ctx}
              view={s}
              selected={alt ? s.alternatives.indexOf(alt) : -1}
              objective={objective}
            />
          )}
        </div>
        <div class="pln-side">
          {s && alt && plan && objective && (
            <ResultDetail ctx={ctx} alt={alt} view={plan} objective={objective} search={s} />
          )}
          <Conditions
            ctx={ctx}
            hasGoal={!!profile}
            goalRace={raceFromProfile(profile)}
            onRentals={() => setDialog('rentals')}
          />
        </div>
      </div>
      <TreeWorkspace
        ctx={ctx}
        onOpen={setNode}
        onImage={() => setDialog('image')}
        onSlots={() => setDialog('slots')}
      />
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

/**
 * 지금 할 일 하나를 큰 버튼으로 둔다: 주자 정하기 → 자동 설계 → 새로 육성할 개체의 덱 짜기.
 * 결과가 나온 뒤의 [자동 설계]는 그 아래 보조 버튼이다
 */
function MainAction({
  ctx,
  request,
  plan,
  onPickRunner,
}: {
  ctx: PlannerCtx;
  request: ReturnType<typeof usePlannerRequest>;
  /** 보고 있는 안. 없으면 null */
  plan: PlanView | null;
  /** 주자 고르기. 목표부터 정해야 하면 null */
  onPickRunner: (() => void) | null;
}) {
  if (!ctx.inputs.runner)
    return (
      <Button variant="primary" size="lg" block onClick={onPickRunner ?? (() => navigate('/goal'))}>
        {onPickRunner ? m.pickRunner : m.setGoal}
      </Button>
    );
  if (search.value?.running)
    return (
      <Button size="lg" block onClick={cancelSearch}>
        {m.actions.cancel}
      </Button>
    );
  const { mode, budgetMs } = ctx.state.settings;
  const design = (primary: boolean) => (
    <Button
      {...(primary ? { variant: 'primary', size: 'lg' } : {})}
      icon="tree"
      block
      disabled={!request || !!ctx.inputs.requiredError}
      onClick={() =>
        request && void startSearch(ctx.data, request, { mode, budgetMs, worker: ctx.worker })
      }
    >
      {m.actions.design}
    </Button>
  );
  const next = canDesignDeck() ? plan?.fresh[0] : undefined;
  if (!next) return design(true);
  return (
    <div class="pln-section">
      <Button variant="primary" size="lg" block onClick={() => designDeckAt(ctx, next.cardId)}>
        {m.actions.deckFor(ctx.card(next.cardId)?.display.name ?? next.cardId)}
      </Button>
      {design(false)}
    </div>
  );
}
