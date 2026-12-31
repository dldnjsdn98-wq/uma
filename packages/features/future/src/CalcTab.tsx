import { navigate } from '@uma/runtime';
import { Segmented } from '@uma/ui';
import { m } from './messages.ts';
import type { FutureData } from './model.ts';
import type { FutureOverride, FuturePlan } from './store.ts';
import { IncomeTab } from './IncomeTab.tsx';
import { StateRow } from './StateRow.tsx';
import { OddsTab } from './OddsTab.tsx';

/** 계산 탭(B2): 기간 수입(FUT-05)과 가챠 기대값(FUT-06)을 골라 본다 */
export function CalcTab({
  kind,
  data,
  plan,
  overrides,
  base,
  onOpenState,
}: {
  kind: 'income' | 'odds';
  data: FutureData;
  plan: FuturePlan;
  overrides: readonly FutureOverride[];
  base: string;
  onOpenState: () => void;
}) {
  return (
    <div class="future-stack">
      <Segmented
        block
        label={m.calc.label}
        value={kind}
        onChange={(v) => navigate(`/future/${v}`, { replace: true })}
        items={[
          { value: 'income', label: m.calc.income },
          { value: 'odds', label: m.calc.odds },
        ]}
      />
      {kind === 'income' ? (
        <>
          <IncomeTab data={data} plan={plan} overrides={overrides} base={base} />
          <StateRow purchases={plan.purchases.length} onOpen={onOpenState} />
        </>
      ) : (
        <OddsTab data={data} />
      )}
    </div>
  );
}
