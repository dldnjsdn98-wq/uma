import type { PersistedValue } from '@uma/runtime';
import { RESOURCE_KEYS, isZero } from '@uma/domain/income';
import { useSignal } from '@preact/signals';
import { Button, Collapsible, toast } from '@uma/ui';
import { m } from './messages.ts';
import type { FuturePlan } from './store.ts';
import { DateField, NumberField } from './fields.tsx';

/**
 * 보유 줄(FUT-01, C3): 접으면 한 줄 요약, 펴면 기준일과 재화 4종을 바로 고친다. 고치면 즉시 다시 계산.
 * 재화가 비어 있을 때만 펼친 채로 시작한다(입력하는 도중에는 접히지 않는다).
 */
export function HoldingsBar({
  plan,
  onOpenState,
}: {
  plan: PersistedValue<FuturePlan>;
  onOpenState: () => void;
}) {
  const p = plan.value.value;
  const open = useSignal(isZero(p.holdings));
  const summary = m.state.holdingsLine(
    RESOURCE_KEYS.filter((k) => p.holdings[k]).map((k) => `${m.res[k]} ${m.n(p.holdings[k])}`),
    p.base,
  );
  const set = (fn: (cur: FuturePlan) => FuturePlan) =>
    void plan.update(fn).catch(() => toast.error(m.actions.saveFailed));
  return (
    <section aria-label={m.state.holdings} data-testid="future-holdings-line">
      <Collapsible title={summary} open={open.value} onOpenChange={(v) => (open.value = v)}>
        <div class="future-holdings" data-testid="future-holdings">
          <DateField
            label={m.state.base}
            help={m.state.baseHelp}
            value={p.base}
            testId="future-base"
            onChange={(v) => set((c) => ({ ...c, base: v }))}
          />
          {RESOURCE_KEYS.map((k) => (
            <NumberField
              key={k}
              label={m.res[k]}
              value={p.holdings[k]}
              testId={`future-hold-${k}`}
              onChange={(v) => set((c) => ({ ...c, holdings: { ...c.holdings, [k]: v ?? 0 } }))}
            />
          ))}
          <div class="future-holdings__action">
            <Button
              variant="ghost"
              icon="sliders"
              onClick={onOpenState}
              data-testid="future-open-state"
            >
              {m.purchase.summary(p.purchases.length)}
            </Button>
          </div>
        </div>
      </Collapsible>
    </section>
  );
}
