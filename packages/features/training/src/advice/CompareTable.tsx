import { HelpIcon, Icon } from '@uma/ui';
import { STAT_KEYS, type StatName } from '@uma/domain/training';
import type {
  SpecialRow,
  TrainingComparison,
  TrainingMarks,
  TrainingRow,
} from '@uma/domain/training-advice';
import { m } from '../messages.ts';

const t = m.advice.compare;
const at = (s: StatName) => STAT_KEYS.indexOf(s);

/**
 * 이번 턴에 눌러 본 훈련 비교(TRN-13 2단계). 패널 300에서 훈련마다 한 줄, 더 좁으면 두 줄이다(D149, advice.css).
 * 두 줄일 때 행을 격자로 바꾸면 표의 역할이 사라져서 role을 적어 둔다.
 * 목표를 쓸 수 없으면 목표 칸과 '가장 많이 채움'이 없다
 */
export function CompareTable({
  compare: { rows, most, special },
}: {
  compare: TrainingComparison;
}) {
  const filled = [...rows, ...(special ? [special] : [])].some(
    (r) => r.status === 'read' && r.fill != null,
  );
  const capped = [...rows, ...(special ? [special] : [])].some(
    (r) => r.status === 'read' && r.capped,
  );
  const marked = rows.some((r) => r.marks);
  const help = [
    t.help,
    ...(marked ? [t.marksHelp] : []),
    ...(filled ? [t.fillHelp] : []),
    ...(capped ? [t.cappedHelp] : []),
    ...(special ? [t.specialHelp] : []),
  ].join('. ');
  const title = most.length ? t.most(most.map((s) => m.stats[at(s)]!)) : t.title;
  return (
    <div class="training-compare">
      <div class="training-compare__head">
        <span class="training-advice__text">
          <strong>{title}</strong>
          {most.length > 0 && (
            <span class="uma-muted">
              {special?.status === 'read' ? t.mostTraining : t.mostReason}
            </span>
          )}
        </span>
        <HelpIcon label={t.title}>{help}</HelpIcon>
      </div>
      <table
        role="table"
        class={`uma-num${marked ? ' training-compare--marked' : ''}`}
        aria-label={t.title}
      >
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
            <th role="columnheader" scope="col" class="training-compare__pt">
              {t.skillPt}
            </th>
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
          {special && <Special row={special} filled={filled} />}
        </tbody>
      </table>
    </div>
  );
}

/** 이름 옆 표시: 글자·숫자·아이콘 모양으로 구분한다(색만으로 구분하지 않음). 좁아서 우정 훈련이면 쌓을 수는 뺀다 */
function Marks({
  marks: { friendship, bond, bondMore, bondUnknown, hint },
}: {
  marks: TrainingMarks;
}) {
  const w = m.advice.training;
  const label = [
    ...(friendship ? [w.friendship(null)] : friendship === null ? [t.friendshipUnknown] : []),
    ...(bond ? [w.bond(bond, bondMore)] : []),
    ...(bondUnknown ? [t.bondUnknown] : []),
    ...(hint ? [t.hint] : []),
  ].join(', ');
  return (
    <>
      <span class="uma-visually-hidden">{`, ${label}`}</span>
      <span class="training-compare__marks" aria-hidden="true">
        {friendship === null && <span>{t.friendship}?</span>}
        {friendship ? (
          <span>{t.friendship}</span>
        ) : (
          bond > 0 && (
            <span>
              <Icon name="users" size={12} />
              {bond}
              {bondMore && '+'}
            </span>
          )
        )}
        {bondUnknown && (
          <span>
            <Icon name="users" size={12} />?
          </span>
        )}
        {hint && <strong>!</strong>}
      </span>
    </>
  );
}

/** 이름 뒤의 칸 수: 스탯 다섯, 스킬 Pt, 목표(있을 때), 실패율 */
const restCols = (filled: boolean) => STAT_KEYS.length + (filled ? 3 : 2);

/** 상한에 걸려 다 오르지 않는 수는 줄을 긋는다: 게임에 적힌 수는 그대로 둔다 */
const Gains = ({
  gains,
  skillPt,
  capped,
}: {
  gains: readonly number[];
  skillPt: number;
  capped?: readonly boolean[];
}) => (
  <>
    {gains.map((g, k) => (
      <td key={k} role="cell" class={g && !capped?.[k] ? undefined : 'uma-muted'}>
        {capped?.[k] ? (
          <>
            <s>{g}</s>
            <span class="uma-visually-hidden">{` ${t.capped}`}</span>
          </>
        ) : (
          g
        )}
      </td>
    ))}
    <td role="cell" class="training-compare__pt">
      {skillPt}
    </td>
  </>
);

/** 섬 특훈 줄(무인도). 훈련과 섞여 보이지 않게 맨 아래에 선을 두고 놓는다. 실패율은 화면에 없다: 0%라고 쓰지 않는다 */
function Special({ row, filled }: { row: SpecialRow; filled: boolean }) {
  const read = row.status === 'read';
  return (
    <tr role="row" class={`training-compare__special${read ? '' : ' uma-muted'}`}>
      <th role="rowheader" scope="row">
        {t.special}
      </th>
      {read ? (
        <>
          <Gains {...row} />
          {filled && (
            <td role="cell" class="training-compare__fill">
              {row.fill}
            </td>
          )}
          <td role="cell" class="training-compare__fail">
            <span aria-hidden="true">-</span>
            <span class="uma-visually-hidden">{t.noFail}</span>
          </td>
        </>
      ) : (
        <td role="cell" colSpan={restCols(filled)}>
          {row.status === 'unseen' ? t.specialUnseen : t.unread}
        </td>
      )}
    </tr>
  );
}

function Row({ row, filled, most }: { row: TrainingRow; filled: boolean; most: boolean }) {
  const name = m.statsShort[at(row.stat)];
  if (row.status !== 'read')
    return (
      <tr role="row" class="uma-muted">
        <th role="rowheader" scope="row">
          <span class="training-compare__name">
            {name}
            {row.marks && <Marks marks={row.marks} />}
          </span>
        </th>
        <td role="cell" colSpan={restCols(filled)}>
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
          {row.marks && <Marks marks={row.marks} />}
        </span>
      </th>
      <Gains {...row} />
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
