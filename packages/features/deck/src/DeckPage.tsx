import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect } from 'preact/hooks';
import type { FeaturePageProps } from '@uma/schema';
import { navigate, useLoad } from '@uma/runtime';
import { Button, EmptyState, PageHeader, Segmented, Skeleton, Tabs } from '@uma/ui';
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
import { compareWhat, deckTab, type TabId } from './view.ts';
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

/** 비교: 인자로 남길 스킬(DECK-10)과 카드 성능(DECK-12) */
function Compare({ ctx, design }: Pick<ShownDesign, 'ctx' | 'design'>) {
  const what = compareWhat.value;
  return (
    <>
      <PageHeader title={m.tabs.compare} />
      <div class="deck-stack">
        <Segmented
          label={m.compareWhat.label}
          items={(['factor', 'perf'] as const).map((value) => ({
            value,
            label: m.compareWhat[value],
          }))}
          value={what}
          onChange={(v) => (compareWhat.value = v)}
        />
        {what === 'factor' ? (
          <CompareTab ctx={ctx} design={design} />
        ) : (
          <PerfTab ctx={ctx} initial={deckCardIds(design).slice(0, 2)} />
        )}
      </div>
    </>
  );
}

function DeckTabs(shown: ShownDesign) {
  const { ctx, design, best } = shown;
  // 덱을 고르지 않았을 때 육성 도우미가 추천과 같은 덱을 불러오게 남긴다(D113)
  useEffect(() => rememberShown(ctx, ownership.all().ssr, best), [ctx, best]);
  const tab = deckTab.value;
  const items = (Object.keys(m.tabs) as TabId[]).map((value) => ({ value, label: m.tabs[value] }));
  return (
    <Tabs items={items} value={tab} onChange={(t) => (deckTab.value = t)} label={m.title}>
      {tab === 'factor' && <FactorTab {...shown} />}
      {tab === 'main' && <MainTab ctx={ctx} />}
      {tab === 'compare' && <Compare ctx={ctx} design={design} />}
    </Tabs>
  );
}

/** 덱을 보이기 전의 화면: 제목은 메뉴 이름이다. 덱이 나오면 탭마다 제 제목을 쓴다 */
const Waiting = ({ children }: { children: ComponentChildren }) => (
  <>
    <PageHeader title={m.title} />
    {children}
  </>
);

function DeckBody() {
  const { data, error, retry } = useLoad(loadDeckData);
  const shown = useDesign(data);
  const status = goalProfileStatus.value;

  if (error)
    return (
      <Waiting>
        <EmptyState
          icon="warning"
          title={m.loadFailed}
          action={<Button onClick={retry}>{m.retry}</Button>}
        />
      </Waiting>
    );
  // 보유 데이터가 실패하면 ready가 오지 않으므로 원인과 다시 시도를 보여 준다(UIUX #01)
  if (!ownership.ready.value && ownership.error.value)
    return (
      <Waiting>
        <EmptyState
          icon="warning"
          title={m.ownershipFailed}
          action={<Button onClick={() => ownership.retry()}>{m.retry}</Button>}
        />
      </Waiting>
    );
  if (status === 'none')
    return (
      <>
        <PageHeader kind="sentence" title={m.noGoal} />
        <Button variant="primary" size="lg" block onClick={() => navigate('/goal')}>
          {m.setGoal}
        </Button>
      </>
    );
  if (status === 'error')
    return (
      <Waiting>
        <EmptyState
          icon="warning"
          title={m.goalFailed}
          action={<Button onClick={() => navigate('/goal')}>{m.setGoal}</Button>}
        />
      </Waiting>
    );
  if (!shown)
    return (
      <Waiting>
        <Loading data={data} />
      </Waiting>
    );
  return <DeckTabs {...shown} />;
}

/**
 * 주소로 탭을 고른다: `/deck/main`은 본육성 덱, `/deck/factor`는 인자작 덱, `/deck/compare`는 비교.
 * `/deck`은 마지막에 보던 탭 그대로다. 탭을 연 뒤에는 주소를 `/deck`으로 바꿔(기록은 늘리지 않는다),
 * 사용자가 탭을 옮기고 다른 화면이나 앱을 다녀와도 처음 주소의 탭으로 되돌아가지 않게 한다
 */
export default function DeckPage({ subpath }: FeaturePageProps) {
  useLayoutEffect(() => {
    if (!Object.hasOwn(m.tabs, subpath)) return;
    deckTab.value = subpath as TabId;
    navigate('/deck', { replace: true });
  }, [subpath]);
  return <DeckBody />;
}
