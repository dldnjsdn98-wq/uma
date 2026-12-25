/** 보유 Pt·상태 할인·균형 규칙(SPB-01·04) */
import { useEffect, useState } from 'preact/hooks';
import { STATUS_DISCOUNTS, type StatusDiscount } from '@uma/domain/budget';
import { Field, HelpIcon, Input, Segmented, Switch } from '@uma/ui';
import { m } from './messages.ts';
import { save } from './save.ts';
import { budgetState } from './state.ts';
import { fmtInt, parsePoints } from './view.ts';

export function Settings() {
  const s = budgetState.value.value;
  const [points, setPoints] = useState(fmtInt(s.points));
  // 칸을 비운 동안에는 0을 채워 넣지 않는다(이어서 새 숫자를 적는다). 칸을 벗어나면 0으로 보인다
  useEffect(
    () => setPoints((text) => (text === '' && s.points === 0 ? text : fmtInt(s.points))),
    [s.points],
  );
  return (
    <div class="spb-settings">
      <Field label={m.settings.points} help={m.settings.pointsHelp}>
        {(id) => (
          <Input
            id={id}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={points}
            onChange={(v) => {
              setPoints(v);
              const n = parsePoints(v);
              if (n != null) void save((st) => ({ ...st, points: n }));
            }}
            onBlur={() => setPoints(fmtInt(budgetState.value.value.points))}
          />
        )}
      </Field>
      <div class="spb-field">
        <span class="spb-label">
          {m.settings.discount} <HelpIcon>{m.settings.discountHelp}</HelpIcon>
        </span>
        <Segmented
          label={m.settings.discount}
          value={String(s.discount)}
          items={STATUS_DISCOUNTS.map((d) => ({
            value: String(d),
            label: m.settings.discounts[d],
          }))}
          onChange={(v) => void save((st) => ({ ...st, discount: Number(v) as StatusDiscount }))}
        />
      </div>
      <div class="spb-field">
        <span class="spb-label">
          {m.settings.balance} <HelpIcon>{m.settings.balanceHelp}</HelpIcon>
        </span>
        <Switch
          checked={s.balance}
          onChange={(balance) => void save((st) => ({ ...st, balance }))}
          label={s.balance ? '켬' : '끔'}
        />
      </div>
    </div>
  );
}
