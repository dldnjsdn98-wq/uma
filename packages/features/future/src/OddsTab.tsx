import { useSignal } from '@preact/signals';
import { useMemo } from 'preact/hooks';
import {
  allocationTable,
  copiesNeeded,
  exactModel,
  monteCarloModel,
  pullsFromBudget,
  successProbability,
  type PullDistribution,
} from '@uma/domain/gacha';
import {
  Button,
  Chart,
  Collapsible,
  HelpIcon,
  Segmented,
  Stat,
  StatRow,
  Table,
  ThemeProvider,
} from '@uma/ui';
import { m } from './messages.ts';
import type { FutureData } from './model.ts';
import { FieldGrid, NumberField, POOL_ITEMS } from './fields.tsx';

type Pool = 'chara' | 'support';

/** 가챠 기대값(FUT-06): 목표 장수 → 필요 횟수 분포, 예산 → 달성 확률, 두 픽업 배분 표 */
export function OddsTab({ data }: { data: FutureData }) {
  const rules = data.gachaRules;
  const pool = useSignal<Pool>('support');
  const owned = useSignal<number | null>(null);
  const stones = useSignal<number | null>(0);
  const target = useSignal<number | null>(4);
  const jewels = useSignal<number | null>(30000);
  const tickets = useSignal<number | null>(0);
  const free = useSignal<number | null>(0);
  /** 몬테카를로 확인 결과와 그때의 분포. 조건이 바뀌어 분포가 달라지면 보이지 않는다 */
  const mc = useSignal<{ dist: PullDistribution; text: string } | null>(null);

  const copies =
    pool.value === 'chara'
      ? copiesNeeded({ pool: 'chara', owned: false })
      : copiesNeeded({
          pool: 'support',
          owned: owned.value !== null,
          limitBreak: owned.value,
          targetLimitBreak: target.value ?? 4,
          stones: stones.value ?? 0,
        });
  const rule = rules.pools[pool.value];
  const dist = useMemo(() => exactModel.distribution(rule, copies), [rule, copies]);
  const pulls = pullsFromBudget(
    { jewels: jewels.value ?? 0, tickets: tickets.value ?? 0, freePulls: free.value ?? 0 },
    rules.pullCost,
  );
  const prob = successProbability(dist, pulls);
  const step = Math.max(1, Math.ceil(dist.max / 40));
  const points = Array.from({ length: Math.floor(dist.max / step) + 1 }, (_, i) => i * step);

  return (
    <div class="future-stack">
      <Segmented
        label={m.odds.pool}
        value={pool.value}
        onChange={(v) => (pool.value = v)}
        items={POOL_ITEMS}
      />
      {pool.value === 'support' && (
        <FieldGrid>
          <NumberField
            label={m.odds.owned}
            help={m.odds.ownedNone}
            allowEmpty
            value={owned.value}
            max={4}
            onChange={(v) => (owned.value = v)}
          />
          <NumberField
            label={m.plan.targetLb}
            value={target.value}
            max={4}
            onChange={(v) => (target.value = v)}
          />
          <NumberField
            label={m.odds.stones}
            value={stones.value}
            max={4}
            onChange={(v) => (stones.value = v)}
          />
        </FieldGrid>
      )}
      <FieldGrid>
        <NumberField
          label={m.odds.jewels}
          value={jewels.value}
          testId="odds-jewels"
          onChange={(v) => (jewels.value = v)}
        />
        <NumberField
          label={m.odds.tickets}
          value={tickets.value}
          onChange={(v) => (tickets.value = v)}
        />
        <NumberField label={m.odds.free} value={free.value} onChange={(v) => (free.value = v)} />
      </FieldGrid>
      <StatRow>
        <Stat label={m.odds.copies} value={String(copies)} help={m.odds.copiesHelp} />
        <Stat
          label={m.odds.mean}
          value={m.n(Math.round(dist.mean))}
          unit="회"
          hint={`${m.n(Math.round(dist.mean) * rules.pullCost)} ${m.res.jewels}`}
        />
        <Stat label={m.odds.median} value={m.n(dist.median)} unit="회" />
        <Stat label={m.odds.p90} value={m.n(dist.p90)} unit="회" />
        <Stat label={m.odds.success} value={m.pct(prob)} hint={m.plan.pullsCount(pulls)} accent />
      </StatRow>
      <Chart
        label={m.odds.chart(dist.mean)}
        labels={points.map(String)}
        series={[
          { name: m.odds.success, data: points.map((n) => Math.round(dist.cdf[n]! * 1000) / 10) },
        ]}
        format={(v) => `${v}%`}
      />
      <Collapsible title={m.more}>
        <div class="future-stack">
          <SplitSection rules={rules} pulls={pulls} />
          <div class="future-inline">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                const r = monteCarloModel(200_000, Date.now() >>> 0).distribution(rule, copies);
                mc.value = { dist, text: m.odds.mcResult(r.mean, Math.abs(r.mean - dist.mean)) };
              }}
            >
              {m.odds.checkMc}
            </Button>
            {mc.value?.dist === dist && <small data-testid="odds-mc">{mc.value.text}</small>}
          </div>
        </div>
      </Collapsible>
    </div>
  );
}

/** 가진 횟수를 두 픽업에 나눌 때의 확률 표(말 1장, 서포트 풀돌 5장 기준) */
function SplitSection({ rules, pulls }: { rules: FutureData['gachaRules']; pulls: number }) {
  const splitPools = useSignal<[Pool, Pool]>(['support', 'support']);
  const side = (pool: Pool) => ({ rule: rules.pools[pool], copies: pool === 'chara' ? 1 : 5 });
  const split = allocationTable(side(splitPools.value[0]), side(splitPools.value[1]), pulls, 4);

  return (
    <>
      <h3 class="future-subhead">
        {m.odds.split} <HelpIcon label={m.odds.split}>{m.odds.splitHelp}</HelpIcon>
      </h3>
      <FieldGrid>
        <Segmented
          label={m.odds.splitA}
          value={splitPools.value[0]}
          onChange={(v) => (splitPools.value = [v, splitPools.value[1]])}
          items={POOL_ITEMS}
        />
        <Segmented
          label={m.odds.splitB}
          value={splitPools.value[1]}
          onChange={(v) => (splitPools.value = [splitPools.value[0], v])}
          items={POOL_ITEMS}
        />
      </FieldGrid>
      <ThemeProvider density="compact">
        <Table
          caption={m.odds.split}
          rows={split}
          rowKey={(r) => String(r.pullsA)}
          columns={[
            { key: 'a', header: m.odds.colA, numeric: true, cell: (r) => m.n(r.pullsA) },
            { key: 'b', header: m.odds.colB, numeric: true, cell: (r) => m.n(r.pullsB) },
            { key: 'pa', header: m.odds.probA, numeric: true, cell: (r) => m.pct(r.probA) },
            { key: 'pb', header: m.odds.probB, numeric: true, cell: (r) => m.pct(r.probB) },
            { key: 'both', header: m.odds.both, numeric: true, cell: (r) => m.pct(r.both) },
          ]}
        />
      </ThemeProvider>
    </>
  );
}
