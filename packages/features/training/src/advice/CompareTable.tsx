import { HelpIcon, Icon } from '@uma/ui';
import { STAT_KEYS, type StatName } from '@uma/domain/training';
import type { TrainingComparison, TrainingRow } from '@uma/domain/training-advice';
import { m } from '../messages.ts';

const t = m.advice.compare;
const at = (s: StatName) => STAT_KEYS.indexOf(s);

/**
 * 이번 턴에 눌러 본 훈련 비교(TRN-13 2단계). 패널 300에서 훈련마다 한 줄, 더 좁으면 두 줄이다(D149, advice.css).
 * 두 줄일 때 행을 격자로 바꾸면 표의 역할이 사라져서 role을 적어 둔다.
 * 목표를 쓸 수 없으면 목표 칸과 '가장 많이 채움'이 없다
 */
export function CompareTable({ compare: { rows, most } }: { compare: TrainingComparison }) {
  const filled = rows.some((r) => r.status === 'read' && r.fill != null);
  const title = most.length ? t.most(most.map((s) => m.stats[at(s)]!)) : t.title;
  return (
    <div class="training-compare">
      <div class="training-compare__head">
        <span class="training-advice__text">
          <strong>{title}</strong>
          {most.length > 0 && <span class="uma-muted">{t.mostReason}</span>}
        </span>
        <HelpIcon label={t.title}>{filled ? `${t.help}. ${t.fillHelp}` : t.help}</HelpIcon>
      </div>
      <table role="table" class="uma-num" aria-label={t.title}>
        <thead role="rowgroup" class="uma-muted">
          <tr role="row">
            <th role="columnheader" scope="col">
              {t.training}
            </th>
            {m.statsShort.map((s) => (
              <th key={s} role="columnheader" scope="col">
                {s}
              </th>
            ))}
            {filled && (
              <th role="columnheader" scope="col" class="training-compare__fill">
                {t.fill}
              </th>
            )}
            <th role="columnheader" scope="col" class="training-compare__fail">
              {t.fail}
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((r) => (
            <Row key={r.stat} row={r} filled={filled} most={most.includes(r.stat)} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Row({ row, filled, most }: { row: TrainingRow; filled: boolean; most: boolean }) {
  const name = m.statsShort[at(row.stat)];
  if (row.status !== 'read')
    return (
      <tr role="row" class="uma-muted">
        <th role="rowheader" scope="row">
          {name}
        </th>
        <td role="cell" colSpan={STAT_KEYS.length + (filled ? 2 : 1)}>
          {row.status === 'unseen' ? t.unseen : t.unread}
        </td>
      </tr>
    );
  return (
    <tr role="row">
      <th role="rowheader" scope="row">
        <span class="training-compare__name">
          {name}
          {/* 색만으로 구분하지 않는다: 별과 굵기, 제목의 이름 */}
          {most && <Icon name="star" size={12} />}
        </span>
      </th>
      {row.gains.map((g, k) => (
        <td key={k} role="cell" class={g ? undefined : 'uma-muted'}>
          {g}
        </td>
      ))}
      {filled && (
        <td role="cell" class="training-compare__fill">
          {most ? <strong>{row.fill}</strong> : row.fill}
        </td>
      )}
      <td role="cell" class="training-compare__fail">
        {row.failRate}%
      </td>
    </tr>
  );
}
