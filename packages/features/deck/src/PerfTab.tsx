import { useMemo, useState } from 'preact/hooks';
import { listedSupports } from '@uma/feature-collection/selectors';
import {
  effectAt,
  peerMaxima,
  PERF_GROUP_KEYS,
  PERF_GROUPS,
  relativePerformance,
  stepOf,
  type LimitBreakStep,
  type PerfCard,
} from '@uma/domain/support-perf';
import type { PerformanceMetricKey } from '@uma/schema/data';
import {
  HelpIcon,
  Picker,
  Select,
  Stat,
  StatRow,
  Table,
  type Column,
  type PickerOption,
} from '@uma/ui';
import { rarityLabel, supportLabel } from './labels.ts';
import { m } from './messages.ts';
import { isUnsetLimitBreak, type DesignContext } from './model.ts';

const METRICS = PERF_GROUP_KEYS.flatMap((g) => PERF_GROUPS[g]);
type StepChoice = 'mine' | '0' | '1' | '2' | '3' | '4';

/** 성능 비교(DECK-12): 두 카드를 내 돌파 또는 지정 돌파에서 비교 */
export function PerfTab({
  ctx,
  initial = [],
}: {
  ctx: DesignContext;
  initial?: readonly string[];
}) {
  const { data } = ctx;
  const [ids, setIds] = useState<[string | null, string | null]>([
    initial[0] ?? null,
    initial[1] ?? null,
  ]);
  const [choice, setChoice] = useState<StepChoice>('mine');

  const { cards, maxima, options } = useMemo(() => {
    const visible = listedSupports(data.catalog, {
      includeUpcoming: ctx.includeUpcoming,
      today: ctx.today,
    });
    const perf = new Map(data.performance.map((p) => [p.id, p]));
    const cards = new Map<string, PerfCard>();
    for (const s of visible) {
      const p = perf.get(s.id);
      if (p) cards.set(s.id, { ...p, type: s.type });
    }
    const options: PickerOption[] = visible
      .filter((s) => cards.has(s.id))
      .map((s) => ({
        value: s.id,
        label: s.display.label,
        keywords: [s.nameJa, s.id],
        description: `${rarityLabel(s.rarity)} ${m.types[s.type]}`,
      }));
    return { cards, maxima: peerMaxima([...cards.values()]), options };
    // 보유(등록한 미출시 카드)와 일정 보정도 목록을 바꾼다. 바뀌면 ctx가 새로 만들어진다(D234)
  }, [ctx]);

  const stepFor = (id: string): LimitBreakStep => {
    const c = cards.get(id)!;
    if (choice !== 'mine') return Number(choice) as LimitBreakStep;
    if (!ctx.ownership.hasSupport(id)) return 4;
    return stepOf(c.rarity, ctx.ownership.supportLB(id) ?? null);
  };
  /** 돌파를 입력하지 않은 SSR(0돌로 비교한다). 돌파를 직접 골랐으면 해당 없음 */
  const isUnset = (id: string) => choice === 'mine' && isUnsetLimitBreak(ctx, id);
  const stepText = (id: string) => (isUnset(id) ? m.perf.unset : m.perf.step(stepFor(id)));
  const picked = ids.filter((id): id is string => !!id && cards.has(id));

  const fmt = (v: number | null) => (v == null ? m.perf.missing : String(v));
  const columns: Column<PerformanceMetricKey>[] = [
    { key: 'metric', header: m.perf.metric, cell: (k) => m.metrics[k] },
    ...picked.map((id, i) => ({
      key: `c${i}`,
      header: `${data.catalog.support(id)?.display.name ?? id} (${stepText(id)})`,
      numeric: true,
      cell: (k: PerformanceMetricKey) => fmt(effectAt(cards.get(id)!, k, stepFor(id))),
    })),
  ];

  return (
    <div class="deck-stack">
      <div class="deck-row">
        {[0, 1].map((i) => {
          const label = i === 0 ? m.perf.cardA : m.perf.cardB;
          const id = ids[i];
          return (
            <div key={i} class="deck-grow deck-section" role="group" aria-label={label}>
              {/* 선택 칸은 고른 값을 보여 주지 않아 위에 이름을 적는다 */}
              <span class="deck-row">
                <span class="uma-muted">{label}</span>
                {id && <span class="uma-strong">{supportLabel(data, id)}</span>}
              </span>
              <Picker
                label={label}
                mode="popover"
                limit={30}
                options={options}
                value={id ?? null}
                onChange={(v) => setIds((cur) => (i === 0 ? [v, cur[1]] : [cur[0], v]))}
              />
            </div>
          );
        })}
        <div class="deck-select">
          <Select
            label={m.perf.level}
            value={choice}
            onChange={setChoice}
            options={[
              { value: 'mine', label: m.perf.mine },
              ...([0, 1, 2, 3, 4] as const).map((s) => ({
                value: String(s) as StepChoice,
                label: m.perf.step(s),
              })),
            ]}
          />
        </div>
      </div>
      {picked.length === 0 ? (
        <p class="uma-muted">{m.perf.pick}</p>
      ) : (
        <>
          {picked.map((id) => {
            const r = relativePerformance(cards.get(id)!, stepFor(id), maxima);
            return (
              <StatRow key={id}>
                <Stat
                  label={data.catalog.support(id)?.display.name ?? id}
                  value={stepText(id)}
                  hint={isUnset(id) ? m.perf.comparedAt(stepFor(id)) : undefined}
                />
                {PERF_GROUP_KEYS.map((g) => (
                  <Stat
                    key={g}
                    label={m.groups[g]}
                    value={r[g].score == null ? '–' : m.n0(r[g].score)}
                    unit="/100"
                  />
                ))}
              </StatRow>
            );
          })}
          <div class="deck-row">
            <span class="uma-muted">{m.perf.relative}</span>
            <HelpIcon>{m.perf.relativeHelp}</HelpIcon>
          </div>
          <Table caption={m.compareWhat.perf} columns={columns} rows={METRICS} rowKey={(k) => k} />
        </>
      )}
    </div>
  );
}
