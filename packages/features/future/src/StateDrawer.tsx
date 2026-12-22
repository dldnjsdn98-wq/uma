import type { PersistedValue } from '@uma/runtime';
import { Collapsible, Drawer, Segmented, Select, toast } from '@uma/ui';
import { futureData } from './data.ts';
import { m } from './messages.ts';
import type { FutureOverride, FuturePlan } from './store.ts';
import { OverridesPanel } from './OverridesPanel.tsx';
import { DateField, FieldGrid, NumberField } from './fields.tsx';
import { PurchaseEditor } from './PurchaseEditor.tsx';

/** 랭크·패키지 구매 일정·월초 상점·기대값(FUT-01). 보유 재화·기준일은 화면 위 보유 줄(HoldingsBar). */
export function StateDrawer({
  open,
  onClose,
  plan,
  overrides,
}: {
  open: boolean;
  onClose: () => void;
  plan: PersistedValue<FuturePlan>;
  overrides: readonly FutureOverride[];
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
        <h3 class="future-subhead">{m.state.ranks}</h3>
        <FieldGrid>
          {rankSelect('circle', 'circle', m.state.circle)}
          {rankSelect('teamRace', 'team-race', m.state.teamRace)}
          {rankSelect('cm', 'cm', m.state.cm)}
          {rankSelect('loh', 'loh', m.state.loh)}
        </FieldGrid>
        <h3 class="future-subhead">{m.state.products}</h3>
        <PurchaseEditor plan={plan} />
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
        {futureData.value && <OverridesPanel data={futureData.value} overrides={overrides} />}
      </div>
    </Drawer>
  );
}
