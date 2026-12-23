import { useEffect, useMemo, useState } from 'preact/hooks';
import type { FeaturePageProps } from '@uma/schema';
import { navigate, todayKst, useLoad } from '@uma/runtime';
import { Button, EmptyState, PageHeader, Skeleton, Tabs } from '@uma/ui';
import { ownership } from '@uma/feature-collection/selectors';
import { activeGoalProfile, goalProfileStatus } from '@uma/feature-goal/selectors';
import { includeUnreleased } from '@uma/feature-shell/selectors';
import { requiredSkills, skillBookmarks } from '@uma/feature-skills/selectors';
import { deckState } from './actions.ts';
import { CompareTab } from './CompareTab.tsx';
import { loadDeckData, type DeckData } from './data.ts';
import { FactorTab } from './FactorTab.tsx';
import { MainTab } from './MainTab.tsx';
import { m } from './messages.ts';
import { computeDesign, deckCardIds, type Design, type DesignContext } from './model.ts';
import { PerfTab } from './PerfTab.tsx';
import { rememberShown } from './shown.ts';
import './deck.css';

type TabId = 'factor' | 'main' | 'compare' | 'perf';
/** 화면을 옮겨도 고른 탭 유지(새로고침하면 처음으로) */
const tabMemory: { value: TabId } = { value: 'factor' };

/** 지금 목표·보유·설정으로 설계한 덱. 아직 없는 입력이 있으면 null */
function useDesign(data: DeckData | undefined) {
  const state = deckState.value.value;
  const profile = activeGoalProfile.value;
  // 시그널은 렌더에서 읽어 바뀌면 다시 계산한다
  const owned = ownership.all();
  const ownershipReady = ownership.ready.value;
  const includeUpcoming = includeUnreleased.value;
  const today = todayKst.value;
  const skillRequired = requiredSkills.value;
  const bookmarks = skillBookmarks.value;

  const ctx: DesignContext | null = useMemo(
    () =>
      data && profile
        ? {
            data,
            profile,
            state,
            ownership,
            includeUpcoming,
            today,
            skillRequired,
            skillBookmarks: bookmarks,
          }
        : null,
    // 보유 집합: all()은 매번 새 객체라 안의 Set·Map(보유가 바뀔 때만 바뀜)을 의존으로 둔다
    [
      data,
      profile,
      state,
      owned.cards,
      owned.ssr,
      includeUpcoming,
      today,
      skillRequired,
      bookmarks,
    ],
  );
  const design = useMemo(
    () => (ctx && ownershipReady ? computeDesign(ctx) : null),
    [ctx, ownershipReady],
  );
  return { ctx, design };
}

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

function DeckTabs({ ctx, design }: { ctx: DesignContext; design: Design }) {
  // 육성 도우미가 화면과 같은 덱을 불러오게 남긴다(D113)
  useEffect(() => rememberShown(ctx, ownership.all().ssr, design), [ctx, design]);
  const [tab, setTab] = useState<TabId>(tabMemory.value);
  const select = (t: TabId) => {
    tabMemory.value = t;
    setTab(t);
  };
  const items = (Object.keys(m.tabs) as TabId[]).map((value) => ({ value, label: m.tabs[value] }));
  return (
    <Tabs items={items} value={tab} onChange={select} label={m.title}>
      {tab === 'factor' && <FactorTab ctx={ctx} design={design} />}
      {tab === 'main' && <MainTab ctx={ctx} />}
      {tab === 'compare' && <CompareTab ctx={ctx} design={design} />}
      {tab === 'perf' && <PerfTab ctx={ctx} initial={deckCardIds(design).slice(0, 2)} />}
    </Tabs>
  );
}

function DeckBody() {
  const { data, error, retry } = useLoad(loadDeckData);
  const { ctx, design } = useDesign(data);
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
  if (!ctx || !design || !deckState.loaded.value) return <Loading data={data} />;
  return <DeckTabs ctx={ctx} design={design} />;
}

export default function DeckPage(_: FeaturePageProps) {
  return (
    <>
      <PageHeader title={m.title} />
      <DeckBody />
    </>
  );
}
