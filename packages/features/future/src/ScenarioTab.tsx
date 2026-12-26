import { useMemo } from 'preact/hooks';
import { todayKst } from '@uma/runtime';
import { EmptyState, Table, ThemeProvider } from '@uma/ui';
import { ownership } from '@uma/feature-collection/selectors';
import { krCalibration } from '@uma/feature-shell/selectors';
import { m } from './messages.ts';
import { buildScenarios, type FutureData, type PlanView, type Scenario } from './model.ts';
import type { FutureOverride, FuturePlan } from './store.ts';

/** 시나리오 비교(FUT-07): 패스·쥬얼팩·픽업 건너뛰기 */
export function ScenarioTab({
  data,
  plan,
  overrides,
  view,
}: {
  data: FutureData;
  plan: FuturePlan;
  overrides: readonly FutureOverride[];
  view: PlanView;
}) {
  const today = todayKst.value;
  // 보유가 바뀌면 다시 계산(cards·ssr은 바뀔 때만 새 객체)
  const own = ownership.all();
  // buildScenarios가 읽는 일정 보정. 바뀌면 다시 계산한다
  const calibration = krCalibration.value;
  const scenarios = useMemo(
    () => buildScenarios(data, plan, overrides, today, m.scenarios, ownership),
    [data, plan, overrides, today, own.cards, own.ssr, calibration],
  );
  const pulled = view.upcoming.filter((b) => view.plans[b.id]?.pull);
  return (
    <ThemeProvider density="compact">
      <Table<Scenario>
        caption={m.scenarios.title}
        rows={scenarios}
        rowKey={(r) => r.id}
        columns={[
          {
            key: 'label',
            header: m.scenarios.name,
            cell: (r) => (r.id === 'current' ? <strong>{r.label}</strong> : r.label),
          },
          {
            key: 'final',
            header: m.scenarios.final,
            numeric: true,
            sortValue: (r) => r.final.jewels,
            cell: (r) => m.n(r.final.jewels),
          },
          {
            key: 'char',
            header: m.resShort.charTickets,
            numeric: true,
            cell: (r) => m.n(r.final.charTickets),
          },
          {
            key: 'sup',
            header: m.resShort.supportTickets,
            numeric: true,
            cell: (r) => m.n(r.final.supportTickets),
          },
          {
            key: 'short',
            header: m.scenarios.short,
            numeric: true,
            cell: (r) => String(r.shortBanners),
          },
          ...pulled.map((b) => ({
            key: `odds-${b.id}`,
            header: b.name.length > 8 ? `${b.name.slice(0, 7)}…` : b.name,
            numeric: true,
            cell: (r: Scenario) => {
              const o = r.odds.find((x) => x.bannerId === b.id);
              return o ? m.pct(o.one) : '';
            },
          })),
        ]}
        empty={<EmptyState icon="sliders" title={m.scenarios.empty} />}
      />
    </ThemeProvider>
  );
}
