import { useEffect } from 'preact/hooks';
import type { FeaturePageProps } from '@uma/schema';
import { navigate, useLoad } from '@uma/runtime';
import { Button, EmptyState, PageHeader, Skeleton, Tabs } from '@uma/ui';
import { ownership } from '@uma/feature-collection/selectors';
import { activeGoalProfile, goalProfileStatus } from '@uma/feature-goal/selectors';
import { CompareTab } from './CompareTab.tsx';
import { loadDeckData, type DeckData } from './data.ts';
import { FactorTab } from './FactorTab.tsx';
import { MainTab } from './MainTab.tsx';
import { m } from './messages.ts';
import { deckCardIds } from './model.ts';
import { PerfTab } from './PerfTab.tsx';
import { rememberShown } from './shown.ts';
import { useDesign, type ShownDesign } from './useDesign.ts';
import { deckTab, type TabId } from './view.ts';
import './deck.css';

/** 무엇을 기다리는지 짧게 알린다(데이터 → 목표 → 보유 → 설계 순) */
function Loading({ data }: { data: DeckData | undefined }) {
  const step = !data
    ? 'data'
    : !activeGoalProfile.value
      ? 'goal'
      : !ownership.ready.value
        ? 'ownership'
        : 'design';
  return (
    <div aria-busy="true" class="deck-stack">
      <p class="uma-muted" role="status">
        {m.loadingStep[step]}
      </p>
      <Skeleton lines={8} />
    </div>
  );
}

function DeckTabs({ ctx, design, retryEvents }: ShownDesign) {
  // 육성 도우미가 화면과 같은 덱을 불러오게 남긴다(D113)
  useEffect(() => rememberShown(ctx, ownership.all().ssr, design), [ctx, design]);
  const tab = deckTab.value;
  const items = (Object.keys(m.tabs) as TabId[]).map((value) => ({ value, label: m.tabs[value] }));
  return (
    <Tabs items={items} value={tab} onChange={(t) => (deckTab.value = t)} label={m.title}>
      {tab === 'factor' && <FactorTab ctx={ctx} design={design} retryEvents={retryEvents} />}
      {tab === 'main' && <MainTab ctx={ctx} />}
      {tab === 'compare' && <CompareTab ctx={ctx} design={design} />}
      {tab === 'perf' && <PerfTab ctx={ctx} initial={deckCardIds(design).slice(0, 2)} />}
    </Tabs>
  );
}

function DeckBody() {
  const { data, error, retry } = useLoad(loadDeckData);
  const shown = useDesign(data);
  const status = goalProfileStatus.value;

  if (error)
    return (
      <EmptyState
        icon="warning"
        title={m.loadFailed}
        action={<Button onClick={retry}>{m.retry}</Button>}
      />
    );
  // 보유 데이터가 실패하면 ready가 오지 않으므로 원인과 다시 시도를 보여 준다(UIUX #01)
  if (!ownership.ready.value && ownership.error.value)
    return (
      <EmptyState
        icon="warning"
        title={m.ownershipFailed}
        action={<Button onClick={() => ownership.retry()}>{m.retry}</Button>}
      />
    );
  if (status === 'none')
    return (
      <EmptyState
        icon="target"
        title={m.noGoal}
        action={
          <Button variant="primary" onClick={() => navigate('/goal')}>
            {m.setGoal}
          </Button>
        }
      />
    );
  if (status === 'error')
    return (
      <EmptyState
        icon="warning"
        title={m.goalFailed}
        action={<Button onClick={() => navigate('/goal')}>{m.setGoal}</Button>}
      />
    );
  if (!shown) return <Loading data={data} />;
  return <DeckTabs {...shown} />;
}

export default function DeckPage(_: FeaturePageProps) {
  return (
    <>
      <PageHeader title={m.title} />
      <DeckBody />
    </>
  );
}
