/** 계승 인자 선택의 추천(TRN-16): 추천 하나와 이유, 누르면 서로 다른 것만 견준다. 값만 받아 그린다 */
import { Badge, Collapsible, HelpIcon } from '@uma/ui';
import { m } from '../messages.ts';
import type { InheritView } from './view.ts';
import '../advice/advice.css';
import './inherit.css';

const t = m.inherit;

export function InheritCard({ view }: { view: InheritView }) {
  const { pick, title, reason, help } = view;
  return (
    <>
      <div class="training-inherit__head">
        {pick != null && <Badge tone="accent">{m.advice.pick}</Badge>}
        <span class="training-advice__text">
          <strong>{title}</strong>
          <span class="training-advice__reason uma-num">{reason}</span>
        </span>
        <HelpIcon label={`${title}: ${m.advice.why}`}>{help}</HelpIcon>
      </div>
      <InheritDiff rows={view.rows} />
    </>
  );
}

/** 두 후보에서 서로 다른 것 */
export function InheritDiff({ rows }: Pick<InheritView, 'rows'>) {
  if (!rows.length) return null;
  return (
    <Collapsible title={t.diff(rows.length)}>
      <table class="training-inherit uma-num" aria-label={t.diff(rows.length)}>
        <thead class="uma-muted">
          <tr>
            <th scope="col">{t.what}</th>
            {([0, 1] as const).map((k) => (
              <th key={k} scope="col">
                {t.offer(k)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <th scope="row">
                {r.label} {r.mark && <span class="uma-muted">{t[r.mark]}</span>}
              </th>
              {r.values.map((v, k) => (
                <td key={k} class={v === t.none ? 'uma-muted' : undefined}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Collapsible>
  );
}
