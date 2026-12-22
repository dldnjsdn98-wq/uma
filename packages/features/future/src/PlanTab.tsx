import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { PersistedValue } from '@uma/runtime';
import { EMPTY_PLAN, balanceSeries, type BannerPlan } from '@uma/domain/future-plan';
import { Button, Chart, CourseRail, EmptyState, Stat, StatRow, toast } from '@uma/ui';
import { fmtDay, m } from './messages.ts';
import { loadPickupNames, pickupNames } from './data.ts';
import {
  dateResolver,
  incomeBefore,
  negativeRuns,
  originalBanner,
  railMarkers,
  type FutureData,
  type PlanView,
} from './model.ts';
import type { FutureOverride, FuturePlan } from './store.ts';
import { PlanTable } from './PlanTable.tsx';
import { PlanDrawer } from './PlanDrawer.tsx';
import { AddBannerDrawer } from './BannerForms.tsx';

/** a − b(일). 진행 중 픽업은 기준일 전에 시작하므로 그래프·레일 위치는 0에서 자른다 */
const days = (a: string, b: string) =>
  Math.max(0, Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000));

export function PlanTab({
  data,
  plan,
  view,
  overrides,
}: {
  data: FutureData;
  plan: PersistedValue<FuturePlan>;
  view: PlanView;
  overrides: readonly FutureOverride[];
}) {
  const selected = useSignal<string | null>(null);
  const adding = useSignal(false);
  const { summary, projections, upcoming, base, horizon } = view;
  const series = balanceSeries(base, plan.value.value.holdings, projections, view.entries, horizon);
  // 그래프는 주 단위로 줄인다
  const weekly = series.filter((_, i) => i % 7 === 0 || i === series.length - 1);
  const min = Math.min(...series.map((s) => s.value));
  const length = Math.max(1, days(horizon, base));
  // 잔액이 0보다 작은 날이 이어지는 구간(UI 점검 #06: 픽업마다 따로 그리면 레일이 빽빽해진다)
  const shortRanges = negativeRuns(series).map((r) => ({
    from: days(r.from, base),
    to: Math.min(length, days(r.to, base)),
    tone: 'danger' as const,
  }));

  const savePlan = (id: string, next: BannerPlan) =>
    void plan
      .update((c) => ({ ...c, plans: { ...c.plans, [id]: next } }))
      .catch(() => toast.error(m.actions.saveFailed));

  const sel = upcoming.find((b) => b.id === selected.value) ?? null;
  const names = pickupNames.value;
  // 폰 폭에서는 레일 라벨을 2개만(글자 폭 때문에)
  const narrow = typeof matchMedia === 'function' && matchMedia('(max-width: 640px)').matches;
  useEffect(() => {
    void loadPickupNames();
  }, []);

  const addDrawer = <AddBannerDrawer open={adding.value} onClose={() => (adding.value = false)} />;
  if (!upcoming.length)
    return (
      <>
        <EmptyState
          icon="calendar"
          title={m.plan.empty}
          action={<Button onClick={() => (adding.value = true)}>{m.plan.addBanner}</Button>}
        />
        {addDrawer}
      </>
    );

  return (
    <div class="future-stack">
      <StatRow>
        <Stat label={m.plan.income} value={m.n(summary.income.jewels)} unit={m.res.jewels} />
        <Stat label={m.plan.spend} value={m.n(summary.spend.jewels)} unit={m.res.jewels} />
        <Stat label={m.plan.final} value={m.n(summary.final.jewels)} unit={m.res.jewels} accent />
        <Stat label={m.plan.shortBanners} value={String(summary.shortBanners)} />
      </StatRow>
      <CourseRail
        label={m.plan.chartTitle}
        length={length}
        step={30}
        minLabelSpacing={110}
        format={(d) => {
          const date = new Date(Date.parse(base) + d * 86_400_000);
          return `${date.getUTCMonth() + 1}월`;
        }}
        // 켠 픽업·다음 픽업·잔액 부족만 표지, 라벨은 겹치지 않게 골라 단다(UI 점검 #06)
        markers={railMarkers(view, names, narrow ? 2 : 5)}
        ranges={shortRanges}
      />
      <Chart
        label={m.plan.chart(min)}
        labels={weekly.map((s) => fmtDay(s.date))}
        series={[{ name: m.plan.chartTitle, data: weekly.map((s) => s.value) }]}
        baseline={{ value: 0 }}
      />
      <PlanTable
        data={data}
        view={view}
        selected={selected.value}
        onSelect={(id) => (selected.value = id)}
      />
      <div>
        <Button variant="ghost" icon="plus" onClick={() => (adding.value = true)}>
          {m.plan.addBanner}
        </Button>
      </div>
      {sel && (
        <PlanDrawer
          banner={sel}
          value={view.plans[sel.id] ?? { ...EMPTY_PLAN, pool: sel.kind }}
          projection={projections.find((p) => p.bannerId === sel.id)!}
          before={incomeBefore(view, sel.id)}
          shardsPerStone={data.gachaRules.shardsPerStone}
          overrides={overrides}
          original={originalBanner(data, overrides, dateResolver(data), sel.id)}
          dates={data.banners.items.find((b) => b.id === sel.id)?.dates}
          onChange={(v) => savePlan(sel.id, v)}
          onClose={() => (selected.value = null)}
        />
      )}
      {addDrawer}
    </div>
  );
}
