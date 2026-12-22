import { useComputed, useSignal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import type { FeaturePageProps } from '@uma/schema';
import { keyedStore, navigate, persisted, todayKst, usePlatform } from '@uma/runtime';
import { Button, Collapsible, EmptyState, PageHeader, Skeleton, Tabs, toast } from '@uma/ui';
import { futureData, futureLoadError, loadFutureData, loadPickupNames } from './data.ts';
import { m } from './messages.ts';
import { buildPlanView } from './model.ts';
import { futureOverridesStore, futurePlanStore, type FutureOverride } from './store.ts';
import { planCsv } from './csv.ts';
import { StateDrawer } from './StateDrawer.tsx';
import { HoldingsBar } from './HoldingsBar.tsx';
import { PlanTab } from './PlanTab.tsx';
import { CalcTab } from './CalcTab.tsx';
import { NextPickupLine } from './NextPickupLine.tsx';
import { EventsTab } from './EventsTab.tsx';
import { ScenarioTab } from './ScenarioTab.tsx';
import './future.css';

type TabId = 'plan' | 'events' | 'calc';
/** 주소 → 탭. 탭을 줄이기 전 주소(income·odds·scenarios)도 그 내용이 있는 곳으로 연다 */
const TAB_OF: Record<string, TabId> = {
  plan: 'plan',
  scenarios: 'plan',
  events: 'events',
  calc: 'calc',
  income: 'calc',
  odds: 'calc',
};

const plan = persisted(futurePlanStore);

/** 사용자 오버라이드 목록(keyed store → 시그널) */
function useOverrides() {
  const list = useSignal<FutureOverride[]>([]);
  useEffect(() => {
    const store = keyedStore(futureOverridesStore);
    const reload = () => void store.list().then((rows) => (list.value = rows.map((r) => r.value)));
    reload();
    return store.subscribe(reload);
  }, []);
  return list;
}

export default function FuturePage({ subpath }: FeaturePageProps) {
  const tab: TabId = TAB_OF[subpath] ?? 'plan';
  const stateOpen = useSignal(false);
  const overrides = useOverrides();
  const platform = usePlatform();

  useEffect(() => {
    void loadFutureData();
    void loadPickupNames();
  }, []);

  const data = futureData.value;
  const view = useComputed(() =>
    futureData.value && plan.loaded.value
      ? buildPlanView(futureData.value, plan.value.value, overrides.value, todayKst.value)
      : null,
  );

  const exportCsv = async () => {
    const v = view.value;
    if (!v) return;
    try {
      const blob = new Blob([planCsv(v.upcoming, v.projections, v.plans)], {
        type: 'text/csv;charset=utf-8',
      });
      await platform.files.save({
        suggestedName: `미래시-${v.base}.csv`,
        data: blob,
        filters: [{ name: 'CSV', extensions: ['csv'] }],
      });
      toast.success(m.actions.exported);
    } catch {
      toast.error(m.actions.exportFailed);
    }
  };

  const tabs = useMemo(
    () =>
      [
        { value: 'plan', label: m.tabs.plan, icon: 'coins' },
        { value: 'events', label: m.tabs.events, icon: 'calendar' },
        { value: 'calc', label: m.tabs.calc, icon: 'gauge' },
      ] as const,
    [],
  );

  return (
    <>
      <PageHeader
        title={m.title}
        actions={
          <>
            <Button icon="download" variant="secondary" onClick={exportCsv} disabled={!view.value}>
              {m.actions.exportCsv}
            </Button>
            {/* 보유 재화는 위 보유 줄에서 바로 넣는다. 이 버튼은 랭크와 구매 일정 같은 계산 조건(UI 점검 #23) */}
            <Button icon="sliders" variant="secondary" onClick={() => (stateOpen.value = true)}>
              {m.actions.state}
            </Button>
          </>
        }
      />
      {futureLoadError.value ? (
        <EmptyState
          icon="warning"
          title={m.loadFailed}
          action={<Button onClick={() => void loadFutureData()}>{m.actions.retry}</Button>}
        />
      ) : !data || !view.value ? (
        <div class="future-stack" aria-busy="true" aria-label={m.loading}>
          <Skeleton height={96} />
          <Skeleton height={240} />
        </div>
      ) : (
        <>
          <div class="future-top">
            <NextPickupLine view={view.value} />
            <HoldingsBar plan={plan} onOpenState={() => (stateOpen.value = true)} />
          </div>
          <Tabs<TabId>
            label={m.tabs.label}
            value={tab}
            onChange={(t) => navigate(`/future/${t}`, { replace: true })}
            items={tabs}
          >
            {tab === 'plan' && (
              <div class="future-stack">
                <PlanTab data={data} plan={plan} view={view.value} overrides={overrides.value} />
                <Collapsible title={m.more} defaultOpen={subpath === 'scenarios'}>
                  <h3 class="future-subhead">{m.scenarios.title}</h3>
                  <ScenarioTab
                    data={data}
                    plan={plan.value.value}
                    overrides={overrides.value}
                    view={view.value}
                  />
                </Collapsible>
              </div>
            )}
            {tab === 'events' && (
              <EventsTab
                data={data}
                view={view.value}
                plan={plan.value.value}
                overrides={overrides.value}
              />
            )}
            {tab === 'calc' && (
              <CalcTab
                kind={subpath === 'odds' ? 'odds' : 'income'}
                data={data}
                plan={plan.value.value}
                overrides={overrides.value}
                base={view.value.base}
              />
            )}
          </Tabs>
        </>
      )}
      <StateDrawer
        open={stateOpen.value}
        onClose={() => (stateOpen.value = false)}
        plan={plan}
        overrides={overrides.value}
      />
    </>
  );
}
