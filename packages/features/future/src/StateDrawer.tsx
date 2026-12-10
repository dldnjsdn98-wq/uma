import type { PersistedValue } from '@uma/runtime';
import { Collapsible, Drawer, Segmented, Select, Switch, toast } from '@uma/ui';
import { futureData } from './data.ts';
import { m } from './messages.ts';
import type { FuturePlan } from './store.ts';
import { DateField, FieldGrid, NumberField } from './fields.tsx';

const RES = ['jewels', 'charTickets', 'supportTickets', 'shards'] as const;

/** 현재 상태 입력(FUT-01). 바꾸는 즉시 저장하고 화면이 다시 계산된다. */
export function StateDrawer({
  open,
  onClose,
  plan,
}: {
  open: boolean;
  onClose: () => void;
  plan: PersistedValue<FuturePlan>;
}) {
  const p = plan.value.value;
  const tables = futureData.value?.income.tables ?? [];
  const ranksOf = (id: string) =>
    tables.find((t) => t.id === id)?.rows.map((r) => ({ value: r.rank, label: r.rank })) ?? [];
  const set = (fn: (cur: FuturePlan) => FuturePlan) =>
    void plan.update(fn).catch(() => toast.error(m.actions.saveFailed));
  const rankSelect = (key: keyof FuturePlan['ranks'], table: string, label: string) => {
    const options = ranksOf(table);
    if (!options.some((o) => o.value === p.ranks[key]))
      options.unshift({ value: p.ranks[key], label: p.ranks[key] });
    return (
      <Select
        label={label}
        value={p.ranks[key]}
        options={options}
        onChange={(v) => set((c) => ({ ...c, ranks: { ...c.ranks, [key]: v } }))}
      />
    );
  };
  return (
    <Drawer open={open} onClose={onClose} title={m.state.title}>
      <div class="future-stack">
        <DateField
          label={m.state.base}
          help={m.state.baseHelp}
          value={p.base}
          testId="future-base"
          onChange={(v) => set((c) => ({ ...c, base: v }))}
        />
        <h3 class="future-subhead">{m.state.holdings}</h3>
        <FieldGrid>
          {RES.map((k) => (
            <NumberField
              key={k}
              label={m.res[k]}
              value={p.holdings[k]}
              testId={`future-hold-${k}`}
              onChange={(v) => set((c) => ({ ...c, holdings: { ...c.holdings, [k]: v ?? 0 } }))}
            />
          ))}
        </FieldGrid>
        <h3 class="future-subhead">{m.state.ranks}</h3>
        <FieldGrid>
          {rankSelect('circle', 'circle', m.state.circle)}
          {rankSelect('teamRace', 'team-race', m.state.teamRace)}
          {rankSelect('cm', 'cm', m.state.cm)}
          {rankSelect('loh', 'loh', m.state.loh)}
        </FieldGrid>
        <h3 class="future-subhead">{m.state.products}</h3>
        <Segmented
          label={m.state.pass}
          value={p.pass}
          onChange={(v) => set((c) => ({ ...c, pass: v }))}
          items={[
            { value: 'premium', label: m.state.passPremium },
            { value: 'normal', label: m.state.passNormal },
          ]}
        />
        <Switch
          label={m.state.dailyPack}
          checked={p.purchases.dailyPack}
          onChange={(v) => set((c) => ({ ...c, purchases: { ...c.purchases, dailyPack: v } }))}
        />
        {p.purchases.dailyPack && (
          <DateField
            label={m.state.dailyPackDate}
            value={p.purchases.dailyPackDate}
            onChange={(v) =>
              set((c) => ({ ...c, purchases: { ...c.purchases, dailyPackDate: v } }))
            }
          />
        )}
        {(['selectTicket', 'heukwoo', 'medalShop'] as const).map((k) => (
          <Switch
            key={k}
            label={m.state[k]}
            checked={p.purchases[k]}
            onChange={(v) => set((c) => ({ ...c, purchases: { ...c.purchases, [k]: v } }))}
          />
        ))}
        <h3 class="future-subhead">{m.state.monthlyShop}</h3>
        <FieldGrid>
          <NumberField
            label={m.state.monthlyChar}
            value={p.monthlyShop.charTickets}
            max={50}
            onChange={(v) =>
              set((c) => ({ ...c, monthlyShop: { ...c.monthlyShop, charTickets: v ?? 0 } }))
            }
          />
          <NumberField
            label={m.state.monthlySupport}
            value={p.monthlyShop.supportTickets}
            max={50}
            onChange={(v) =>
              set((c) => ({ ...c, monthlyShop: { ...c.monthlyShop, supportTickets: v ?? 0 } }))
            }
          />
        </FieldGrid>
        <Collapsible title={m.state.expected}>
          <div class="future-stack">
            <Segmented
              label={m.state.expected}
              value={p.expectedMode}
              onChange={(v) => set((c) => ({ ...c, expectedMode: v }))}
              items={[
                { value: 'simple', label: m.state.simple },
                { value: 'calc', label: m.state.calc },
              ]}
            />
            {p.expectedMode === 'simple' && (
              <FieldGrid>
                <NumberField
                  label={m.state.simpleChara}
                  value={p.simpleExpected.chara}
                  onChange={(v) =>
                    set((c) => ({ ...c, simpleExpected: { ...c.simpleExpected, chara: v ?? 0 } }))
                  }
                />
                <NumberField
                  label={m.state.simpleSupport}
                  value={p.simpleExpected.support}
                  onChange={(v) =>
                    set((c) => ({ ...c, simpleExpected: { ...c.simpleExpected, support: v ?? 0 } }))
                  }
                />
              </FieldGrid>
            )}
            <DateField
              label={m.state.horizon}
              help={m.state.horizonHelp}
              value={p.horizon}
              onChange={(v) => set((c) => ({ ...c, horizon: v }))}
            />
          </div>
        </Collapsible>
      </div>
    </Drawer>
  );
}
