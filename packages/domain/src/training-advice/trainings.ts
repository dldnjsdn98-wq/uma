/**
 * 훈련마다의 이유와 표시(TRN-13 3단계). 우정 훈련 → 우정 쌓기 → 핵심 힌트 순서로 훈련을 하나씩 고르고, 같은 훈련이면
 * 한 줄로 모은다. 점수로 합치지 않는다. 화면에서 읽은 칸이 없으면 아무것도 내지 않는다
 */
import type { StatName } from '../training/index.ts';
import { bondCount, friendshipCount, friendshipOf } from './bond.ts';
import type { TrainingComparison, TrainingMarks } from './compare.ts';
import { deckKeyHints, hintedTrainings, hintReason } from './hint.ts';
import { BOND_MIN } from './limits.ts';
import {
  STAT_KEYS,
  type Advice,
  type AdviceGroup,
  type AdviceInput,
  type TrainingMenuRead,
  type TrainingReason,
} from './types.ts';

/** 못 읽은 실패율은 100%보다 뒤 */
const UNREAD_FAIL = 101;

type Off = ReadonlySet<AdviceGroup>;

/** 같은 훈련을 다시 눌렀으면 나중 값 */
const latest = (i: AdviceInput): TrainingMenuRead[] => [
  ...new Map((i.menus ?? []).map((r) => [r.selected, r])).values(),
];

type Row = Extract<Advice, { kind: 'training' }>;

/** 이번 턴에 읽은 것에서 아는 훈련들 */
function known(i: AdviceInput, off: Off) {
  const menus = latest(i);
  return {
    menus,
    friendly: off.has('bond') ? [] : STAT_KEYS.filter((s) => friendshipOf(menus, s)),
    hinted: off.has('hints') ? [] : hintedTrainings(menus),
  };
}
type Known = ReturnType<typeof known>;

function rowOf(i: AdviceInput, off: Off, read: TrainingMenuRead, k: Known): Row {
  const reasons: TrainingReason[] = [];
  if (k.friendly.includes(read.selected))
    reasons.push({ kind: 'friendship', count: friendshipCount(read) || null });
  const b = off.has('bond') ? null : bondCount(read, i.turn?.turn ?? 0);
  if (b && b.bond >= BOND_MIN) reasons.push({ kind: 'bond', count: b.bond, more: b.more });
  const hint = k.hinted.includes(read.selected) ? hintReason(i, read) : null;
  if (hint) reasons.push(hint);
  return { kind: 'training', stat: read.selected, reasons, failRate: read.failRate };
}

/** 이유 안에서의 순서: 서포트가 많은 쪽, 힌트는 누구인지 아는 쪽 */
const weight = (r: TrainingReason) => (r.kind === 'hint' ? (r.supportId ? 1 : 0) : (r.count ?? 0));

/** 이 이유로 말할 훈련. 같으면 실패율이 낮은 쪽(못 읽었으면 뒤로) */
function pick(rows: readonly Row[], kind: TrainingReason['kind']): Row | undefined {
  return rows
    .flatMap((row) => {
      const reason = row.reasons.find((r) => r.kind === kind);
      return reason ? [{ row, weight: weight(reason) }] : [];
    })
    .sort(
      (a, b) =>
        b.weight - a.weight || (a.row.failRate ?? UNREAD_FAIL) - (b.row.failRate ?? UNREAD_FAIL),
    )[0]?.row;
}

/**
 * 눌러 본 우정 훈련 → 안 눌러 본 우정 훈련(모두) → 우정 쌓기 → 핵심 힌트. 턴을 모르면 지난 턴의 값일 수 있어 내지 않는다
 */
export function trainingRows(i: AdviceInput, off: Off): Advice[] {
  const k = known(i, off);
  if (!i.turn || !k.menus.length) return [];
  const rows = k.menus.map((r) => rowOf(i, off, r, k));
  const unseen = (stats: readonly StatName[]) =>
    stats.filter((s) => !k.menus.some((r) => r.selected === s));
  const names = deckKeyHints(i);

  const friendly = unseen(k.friendly);
  const both = names.length ? friendly.filter((s) => k.hinted.includes(s)) : [];
  const hint = pick(rows, 'hint');
  // 우정 훈련으로 이미 말한 훈련은 되풀이하지 않는다
  const hinted = hint || !names.length ? [] : unseen(k.hinted).filter((s) => !both.includes(s));
  const out: (Advice | undefined | false)[] = [
    pick(rows, 'friendship'),
    friendly.length > 0 && {
      kind: 'friendship-buttons',
      stats: friendly,
      hint: both.length ? { stats: both, names } : null,
    },
    pick(rows, 'bond'),
    hint,
    hinted.length > 0 && { kind: 'hint-buttons', stats: hinted, names },
  ];
  return [...new Set(out.filter((x) => !!x))];
}

/** 비교 표에 우정·`!`를 더한다. 읽은 칸이 없으면 받은 그대로다 */
export function markComparison(
  c: TrainingComparison,
  i: AdviceInput,
  off: Off,
): TrainingComparison {
  const k = known(i, off);
  // 얼굴이 가려진 훈련이 0명처럼 보이지 않게 한다. 새 칸을 하나도 못 읽는 곳에서는 전과 같다
  const reading = k.menus.some(
    (r) => r.partners || r.hintButtons || r.friendshipButtons || r.island,
  );
  const bordered = k.menus.some((r) => r.friendshipButtons);
  const rows = c.rows.map((row) => {
    const read = off.has('bond') ? undefined : k.menus.find((r) => r.selected === row.stat);
    const b = read && bondCount(read, i.turn?.turn ?? 0);
    const bond = b?.bond ?? 0;
    const missed = !!read && (b ? b.more : reading);
    const lit = off.has('bond') ? false : friendshipOf(k.menus, row.stat);
    // 테두리를 읽는 인식이 모른다고 했으면 안 눌러 본 훈련에도 모름을 붙인다
    const friendship = lit ?? (bordered ? null : false);
    const marks: TrainingMarks = {
      friendship,
      bond,
      bondMore: bond > 0 && missed,
      bondUnknown: friendship === false && !bond && (missed || (reading && !!read && lit === null)),
      hint: k.hinted.includes(row.stat),
    };
    return friendship !== false || bond || marks.bondUnknown || marks.hint
      ? { ...row, marks }
      : row;
  });
  return { ...c, rows };
}
