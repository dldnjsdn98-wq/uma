import { useComputed, useSignal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import type { FeaturePageProps } from '@uma/schema';
import { keyedStore, navigate, persisted, todayKst, usePlatform } from '@uma/runtime';
import { Button, EmptyState, PageHeader, Skeleton, Tabs, toast } from '@uma/ui';
import { futureData, futureLoadError, loadFutureData } from './data.ts';
import { m } from './messages.ts';
import { buildPlanView } from './model.ts';
import { futureOverridesStore, futurePlanStore, type FutureOverride } from './store.ts';
import { planCsv } from './csv.ts';
import { StateDrawer } from './StateDrawer.tsx';
import { HoldingsBar } from './HoldingsBar.tsx';
import { PlanTab } from './PlanTab.tsx';
import { IncomeTab } from './IncomeTab.tsx';
import { OddsTab } from './OddsTab.tsx';
import { EventsTab } from './EventsTab.tsx';
import { ScenarioTab } from './ScenarioTab.tsx';
import './future.css';

const TABS = ['plan', 'income', 'odds', 'events', 'scenarios'] as const;
type TabId = (typeof TABS)[number];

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
  const tab: TabId = (TABS as readonly string[]).includes(subpath) ? (subpath as TabId) : 'plan';
  const stateOpen = useSignal(false);
  const overrides = useOverrides();
  const platform = usePlatform();

  useEffect(() => {
    void loadFutureData();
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
        { value: 'income', label: m.tabs.income, icon: 'receipt' },
        { value: 'odds', label: m.tabs.odds, icon: 'activity' },
        { value: 'events', label: m.tabs.events, icon: 'calendar' },
        { value: 'scenarios', label: m.tabs.scenarios, icon: 'sliders' },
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
          <HoldingsBar plan={plan} onOpenState={() => (stateOpen.value = true)} />
          <Tabs<TabId>
            label={m.tabs.label}
            value={tab}
            onChange={(t) => navigate(`/future/${t}`, { replace: true })}
            items={tabs}
          >
            {tab === 'plan' && (
              <PlanTab data={data} plan={plan} view={view.value} overrides={overrides.value} />
            )}
            {tab === 'income' && (
              <IncomeTab
                data={data}
                plan={plan.value.value}
                overrides={overrides.value}
                base={view.value.base}
              />
            )}
            {tab === 'odds' && <OddsTab data={data} />}
            {tab === 'events' && (
              <EventsTab
                data={data}
                view={view.value}
                plan={plan.value.value}
                overrides={overrides.value}
              />
            )}
            {tab === 'scenarios' && (
              <ScenarioTab
                data={data}
                plan={plan.value.value}
                overrides={overrides.value}
                view={view.value}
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
