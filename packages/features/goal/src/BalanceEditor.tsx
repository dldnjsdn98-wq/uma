import type { BalanceRule } from '@uma/schema/goal';
import { Button, Field, Input, Select, Switch } from '@uma/ui';
import { m } from './messages.ts';

export interface BalanceEditorProps {
  rules: readonly BalanceRule[];
  custom: boolean;
  onChange: (rule: BalanceRule) => void;
  onReset: () => void;
}

function NumberInput({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <Field label={label}>
      {(id) => (
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          value={String(value)}
          onChange={(s) => {
            const n = Number(s);
            if (s.trim() !== '' && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
          }}
        />
      )}
    </Field>
  );
}

const title = (r: BalanceRule) => {
  switch (r.kind) {
    case 'recovery':
      return m.balance.recovery;
    case 'acceleration':
      return m.balance.acceleration;
    case 'diminishing':
      return m.balance.diminishing(m.categories[r.category]);
    case 'aptitude':
      return m.balance.aptitude(m.balance.aptitudeTargets[r.target]);
  }
};

/** 균형 규칙 편집(GOAL-04). 고치면 목표에 저장되고, [기본값]은 거리·각질 프리셋으로 돌린다 */
export function BalanceEditor({ rules, custom, onChange, onReset }: BalanceEditorProps) {
  return (
    <div class="goal-stack" data-testid="balance-editor">
      <ul class="goal-rules">
        {rules.map((r) => (
          <li key={r.id} class="goal-rule">
            <Switch
              checked={r.enabled}
              onChange={(enabled) => onChange({ ...r, enabled })}
              label={title(r)}
            />
            <div class="goal-rule__fields">
              {r.kind === 'recovery' && (
                <NumberInput
                  label={m.balance.recoveryMin}
                  value={r.minPct}
                  min={0}
                  max={50}
                  step={0.5}
                  onChange={(minPct) => onChange({ ...r, minPct })}
                />
              )}
              {r.kind === 'acceleration' && (
                <NumberInput
                  label={m.balance.accelerationMin}
                  value={r.minCount}
                  min={0}
                  max={5}
                  onChange={(minCount) => onChange({ ...r, minCount: Math.round(minCount) })}
                />
              )}
              {r.kind === 'diminishing' && (
                <>
                  <NumberInput
                    label={m.balance.softCap}
                    value={r.softCap}
                    min={0}
                    max={20}
                    onChange={(softCap) => onChange({ ...r, softCap: Math.round(softCap) })}
                  />
                  <NumberInput
                    label={m.balance.decay}
                    value={r.decay}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(decay) => onChange({ ...r, decay })}
                  />
                </>
              )}
              {r.kind === 'aptitude' && (
                <Field label={m.balance.minGrade}>
                  {(id) => (
                    <Select
                      id={id}
                      value={String(r.minGrade)}
                      options={Object.entries(m.balance.grades).map(([k, v]) => ({
                        value: k,
                        label: v,
                      }))}
                      onChange={(v) => onChange({ ...r, minGrade: Number(v) })}
                    />
                  )}
                </Field>
              )}
            </div>
          </li>
        ))}
      </ul>
      {custom && (
        <div>
          <Button variant="secondary" size="sm" onClick={onReset}>
            {m.balance.reset}
          </Button>
        </div>
      )}
    </div>
  );
}
