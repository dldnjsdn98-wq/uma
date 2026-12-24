/**
 * 훈련마다의 이유와 표시(TRN-13 3단계). 우정 훈련 → 우정 쌓기 → 핵심 힌트 순서로 훈련을 하나씩 고르고, 같은 훈련이면
 * 한 줄로 모은다. 점수로 합치지 않는다. 화면에서 읽은 칸이 없으면 아무것도 내지 않는다
 */
import type { StatName } from '../training/index.ts';
import { bondCount } from './bond.ts';
import type { TrainingComparison, TrainingMarks } from './compare.ts';
import { deckKeyHints, hintedTrainings, hintReason } from './hint.ts';
import { BOND_MIN } from './limits.ts';
import type {
  Advice,
  AdviceGroup,
  AdviceInput,
  TrainingMenuRead,
  TrainingReason,
} from './types.ts';

/** 못 읽은 실패율은 100%보다 뒤 */
const UNREAD_FAIL = 101;

type Off = ReadonlySet<AdviceGroup>;

/** 같은 훈련을 다시 눌렀으면 나중 값 */
const latest = (i: AdviceInput): TrainingMenuRead[] => [
  ...new Map((i.menus ?? []).map((r) => [r.selected, r])).values(),
];

type Row = Extract<Advice, { kind: 'training' }>;

function rowOf(i: AdviceInput, off: Off, read: TrainingMenuRead, hinted: boolean): Row {
  const reasons: TrainingReason[] = [];
  const b = off.has('bond') ? null : bondCount(read, i.turn?.turn ?? 0);
  if (b?.friendship) reasons.push({ kind: 'friendship', count: b.friendship });
  if (b && b.bond >= BOND_MIN) reasons.push({ kind: 'bond', count: b.bond, more: b.bondMore });
  const hint = hinted ? hintReason(i, read) : null;
  if (hint) reasons.push(hint);
  return { kind: 'training', stat: read.selected, reasons, failRate: read.failRate };
}

/** 이유 안에서의 순서: 서포트가 많은 쪽, 힌트는 누구인지 아는 쪽 */
const weight = (r: TrainingReason) => (r.kind === 'hint' ? (r.supportId ? 1 : 0) : r.count);

/** 훈련 하나에 한 줄. 턴을 모르면 지난 턴의 값일 수 있어 내지 않는다 */
export function trainingRows(i: AdviceInput, off: Off): Advice[] {
  const menus = latest(i);
  if (!i.turn || !menus.length) return [];
  const hinted: StatName[] = off.has('hints') ? [] : hintedTrainings(menus);
  const rows = menus.map((r) => rowOf(i, off, r, hinted.includes(r.selected)));
  const out: Advice[] = [];
  for (const kind of ['friendship', 'bond', 'hint'] as const) {
    const [first] = rows
      .flatMap((row) => {
        const reason = row.reasons.find((r) => r.kind === kind);
        return reason ? [{ row, weight: weight(reason) }] : [];
      })
      // 같으면 실패율이 낮은 쪽(못 읽었으면 뒤로)
      .sort(
        (a, b) =>
          b.weight - a.weight || (a.row.failRate ?? UNREAD_FAIL) - (b.row.failRate ?? UNREAD_FAIL),
      );
    if (first) {
      if (!out.includes(first.row)) out.push(first.row);
    } else if (kind === 'hint') {
      const stats = hinted.filter((s) => !menus.some((r) => r.selected === s));
      const names = stats.length ? deckKeyHints(i) : [];
      if (names.length) out.push({ kind: 'hint-buttons', stats, names });
    }
  }
  return out;
}

/** 비교 표에 우정·`!`를 더한다. 읽은 칸이 없으면 받은 그대로다 */
export function markComparison(
  c: TrainingComparison,
  i: AdviceInput,
  off: Off,
): TrainingComparison {
  const menus = latest(i);
  const hinted = off.has('hints') ? [] : hintedTrainings(menus);
  // 얼굴이 가려진 훈련이 0명처럼 보이지 않게 한다. 새 칸을 하나도 못 읽는 곳에서는 전과 같다
  const reading = menus.some((r) => r.partners || r.hintButtons || r.island);
  const rows = c.rows.map((row) => {
    const read = off.has('bond') ? undefined : menus.find((r) => r.selected === row.stat);
    const b = read ? bondCount(read, i.turn?.turn ?? 0) : null;
    const marks: TrainingMarks = {
      friendship: b?.friendship ?? 0,
      bond: b?.bond ?? 0,
      bondMore: b?.bondMore ?? false,
      bondUnknown: b?.bondUnknown ?? (reading && !!read),
      hint: hinted.includes(row.stat),
    };
    return marks.friendship || marks.bond || marks.bondUnknown || marks.hint
      ? { ...row, marks }
      : row;
  });
  return { ...c, rows };
}
