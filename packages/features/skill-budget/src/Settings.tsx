/** 보유 Pt(늘 보임)와 상태 할인·균형 규칙(접는 행, SPB-01·04) */
import { useEffect, useRef, useState } from 'preact/hooks';
import { STATUS_DISCOUNTS, type StatusDiscount } from '@uma/domain/budget';
import { Collapsible, Field, HelpIcon, Input, Segmented, Switch } from '@uma/ui';
import { m } from './messages.ts';
import { save, savePlan } from './save.ts';
import { budgetPoints, budgetState } from './state.ts';
import { effectiveDiscount, setPoints } from './sync-model.ts';
import { fmtInt, parsePoints } from './view.ts';

/** run = 이 칸이 보이는 육성 */
export function PointsField({ run }: { run: string | null }) {
  const { points } = budgetPoints.value;
  // 모르는 Pt는 비워 둔다. 0은 정말 0 Pt일 때만 보인다
  const shown = points == null ? '' : fmtInt(points);
  const [text, setText] = useState(shown);
  const editing = useRef(false);
  // 칸을 비운 동안에는 값을 채워 넣지 않는다(이어서 새 숫자를 적는다). 칸을 벗어나면 보인다
  useEffect(() => setText((now) => (now === '' && editing.current ? now : shown)), [shown]);
  return (
    <Field label={m.settings.points} help={m.settings.pointsHelp}>
      {(id) => (
        <Input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={text}
          onChange={(v) => {
            editing.current = true;
            setText(v);
            const n = parsePoints(v);
            // 비우면 직접 적은 값을 지우고 육성의 값으로 돌아간다
            if (v.trim() === '') void savePlan(run, (st) => setPoints(st, null));
            else if (n != null) void savePlan(run, (st) => setPoints(st, n));
          }}
          onBlur={() => {
            editing.current = false;
            const now = budgetPoints.value.points;
            setText(now == null ? '' : fmtInt(now));
          }}
        />
      )}
    </Field>
  );
}

/** 자주 바꾸지 않는 조건. 접은 행에 지금 값을 보인다 */
export function Conditions() {
  const s = budgetState.value.value;
  const discount = effectiveDiscount(s);
  return (
    <Collapsible title={m.settings.title} look="row" value={m.settings.value(discount, s.balance)}>
      <div class="spb-settings">
        <div class="spb-field">
          <span class="spb-label">
            {m.settings.discount} <HelpIcon>{m.settings.discountHelp}</HelpIcon>
          </span>
          <Segmented
            label={m.settings.discount}
            value={String(discount)}
            items={STATUS_DISCOUNTS.map((d) => ({
              value: String(d),
              label: m.settings.discounts[d],
            }))}
            onChange={(v) =>
              void save((st) => ({
                ...st,
                discount: Number(v) as StatusDiscount,
                discountByUser: true,
              }))
            }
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
    </Collapsible>
  );
}
