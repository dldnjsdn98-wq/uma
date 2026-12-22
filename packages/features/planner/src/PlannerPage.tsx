import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { FeaturePageProps } from '@uma/schema';
import { navigate, useLoad } from '@uma/runtime';
import { Button, EmptyState, PageHeader, Skeleton } from '@uma/ui';
import { activeGoalProfile, goalProfileStatus } from '@uma/feature-goal/selectors';
import { forgetOriginal, plannerState, rememberOriginal } from './actions.ts';
import { Advanced } from './Advanced.tsx';
import { loadPlannerData } from './data.ts';
import { ImageDialog } from './ImageDialog.tsx';
import { m } from './messages.ts';
import { raceFromProfile, requestSignature } from './model.ts';
import { NodeDrawer } from './NodeDrawer.tsx';
import { RecommendDialog } from './RecommendDialog.tsx';
import { RentalDialog } from './RentalDialog.tsx';
import { Results } from './Results.tsx';
import { RunnerSummary } from './RunnerSummary.tsx';
import { abandonSearch, cancelSearch, search, startSearch, watchSignature } from './search.ts';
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
          <RunnerSummary ctx={ctx} runner={runner} profile={profile} />
        )}
        <Advanced
          ctx={ctx}
          hasGoal={!!profile}
          goalRace={raceFromProfile(profile)}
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
