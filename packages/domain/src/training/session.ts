/**
 * 육성 세션 입구: 기록·상태 타입, 기록 → 상태(`replay.ts`, 규칙도 거기), 새 육성 감지. 턴·스탯은 `turns.ts`
 */
import { compactLog } from './log.ts';
import { replay } from './replay.ts';
import type {
  TrainingContext,
  TrainingEntry,
  TrainingEntryBody,
  TrainingState,
  TurnSnapshot,
} from './session-types.ts';
import { DEBUT_TURN, isBeforeDebut, parseTrainingDate } from './text.ts';
import { cleanStat, droppedStat, droppedTogether, UNKNOWN_TURN } from './turns.ts';

type Hud = Extract<TrainingEntryBody, { kind: 'hud' }>;

export * from './session-types.ts';
export * from './log.ts';
export { HINT_REPEAT_MS, replay } from './replay.ts';
export { NEW_RUN_DROPS, SKILL_PT_DROP_MIN, STAT_DROP_MIN, UNKNOWN_TURN } from './turns.ts';

/** 기록을 하나 더한 상태(= replay(log + entry)). 기록 배열과 상태를 함께 돌려준다 */
export function reduce(
  log: readonly TrainingEntry[],
  entry: TrainingEntry,
  ctx: TrainingContext = {},
): { log: TrainingEntry[]; state: TrainingState } {
  const next = compactLog([...log, entry]);
  return { log: next, state: replay(next, ctx) };
}

/** 마지막 턴 스냅숏(현재 상황) */
export const latestTurn = (s: TrainingState): TurnSnapshot | null => s.turns.at(-1) ?? null;

/** 마지막 턴에서 앞 턴의 값을 이어 온 칸을 모르는 것으로 비운 것. 지금 값으로 셈할 때 쓴다(D350) */
export function latestRead(s: TrainingState): TurnSnapshot | null {
  const t = latestTurn(s);
  if (!t?.carried) return t;
  const { stats, skillPt } = t.carried;
  return {
    ...t,
    stats: t.stats.map((v, i) => (stats[i] ? null : v)),
    skillPt: skillPt ? null : t.skillPt,
  };
}

/** 새 육성으로 보는 기준: 턴이 이만큼 이상 되돌아가고 **그리고** 줄 수 없는 값이 여럿 함께 줄었을 때 */
export const NEW_RUN_TURN_BACK = 3;
/**
 * 들어온 HUD가 지금 세션과 다른(새) 육성의 근거인지. 육성 안에서 턴은 되돌아가지 않고 스탯은 거의 줄지 않는다.
 * 근거 하나로는 넘어가지 않는다: 턴 되돌아감 **과** 여러 값의 감소가 함께 있어야 한다.
 * - APK 108: 새 육성을 같은 세션에 이어 적음 → 도입
 * - APK 109: 트레이닝 화면의 남은 턴 0 오독 하나로 가짜 새 육성 → 두 근거로 좁힘
 * - APK 118: 몇 턴만 하고 다시 시작하면 스탯 합이 14%만 줄어 합의 비율(85%)에 걸림 → 줄어든 칸 수로 본다(D83).
 *   한 칸만 자릿수를 잃은 오독(124 → 24)은 한 칸이라 걸러진다
 *
 * 사용자가 끝낸 육성이면 다음 육성을 기다리는 중이라 한 턴만 되돌아가고 스탯 둘만 줄어도 된다(D87)
 */
export const isNewRun = (state: TrainingState, hud: Hud): boolean =>
  newRunEvidence(state, hud) === 'yes';

/** HUD의 턴. 시기를 못 읽었으면 null */
export const hudTurn = (hud: Pick<Hud, 'dateText' | 'turnsLeft' | 'raceDay'>): number | null =>
  // 데뷔 이전의 '실전'은 데뷔전 날이다(D372)
  hud.raceDay && isBeforeDebut(hud.dateText)
    ? DEBUT_TURN
    : (parseTrainingDate(hud.dateText, null, hud.turnsLeft)?.turn ?? null);

/** `isNewRun`의 근거. 'unsure' = 턴은 되돌아갔는데 값을 아직 확인하지 못함: 적지도 넘어가지도 말고 기다린다(D126) */
export function newRunEvidence(
  state: TrainingState,
  hud: Hud,
  /** 이 기록을 연 채 육성 시작 확인 화면을 봤는지(D148) */
  startSeen = false,
): 'yes' | 'unsure' | 'no' {
  const last = state.turns.filter((t) => t.turn !== UNKNOWN_TURN).at(-1);
  if (!last) return 'no';
  const turn = hudTurn(hud);
  if (startSeen && !state.ended) return afterStart(last, hud, turn);
  if (turn == null || turn > last.turn - (state.ended ? 1 : NEW_RUN_TURN_BACK)) return 'no';
  return droppedTogether(last, hud, state.ended);
}

/**
 * 시작 확인 화면을 본 뒤의 HUD(D148): 새 육성이거나, 시작을 취소하고 하던 육성으로 돌아온 것이다. 돌아왔으면 턴이 되돌아가지 않고
 * 같은 턴의 스탯도 그대로다(스킬을 사면 Pt만 바뀐다). 그래서 한 턴만 되돌아가도, 같은 턴인데 스탯이 둘 넘게 달라도 새 육성이다
 */
function afterStart(last: TurnSnapshot, hud: Hud, turn: number | null): 'yes' | 'unsure' | 'no' {
  if (turn == null) return 'unsure';
  // 새 육성의 첫 턴들을 못 읽고 지나왔을 수 있다: 값이 함께 줄었으면 새 육성이다
  const read = hud.stats.map((v, i) => (hud.agree?.stats[i] === 0 ? null : cleanStat(v)));
  if (turn > last.turn) {
    const seen = droppedTogether(last, hud);
    if (seen !== 'unsure') return seen;
    // 칸이 덮였을 뿐 하던 육성일 수도 있다: 읽은 칸이 있고 하나도 줄지 않았으면 이어진 것이다
    const some = read.some((v) => v != null);
    return some && read.every((v, i) => v == null || v >= (last.stats[i] ?? 0)) ? 'no' : 'unsure';
  }
  const unread = hud.stats.filter((v, i) => v != null && read[i] == null).length;
  if (turn < last.turn)
    return read.filter((v) => v != null).length >= SAME_STATS ? 'yes' : 'unsure';
  const changed = read.filter((v, i) => v != null && last.stats[i] != null && v !== last.stats[i]);
  return changed.length >= 2 ? 'yes' : changed.length + unread >= 2 ? 'unsure' : 'no';
}

/**
 * 이 화면에서 읽지 않은 칸(agree 0: 확인을 기다리거나 가려져 앞에 낸 값) 가운데, 이 기록에서 한 번도 읽지 않은 칸을 비운 HUD.
 * 인식기는 육성이 바뀐 것을 몰라, 그 값은 앞 육성의 것이다(D126, D152). 이 기록에서 읽은 적이 있으면 그대로 둔다(D85)
 */
export function withoutUnread(hud: Hud, log: readonly TrainingEntry[] = []): Hud {
  const { agree } = hud;
  if (!agree || !(agree.skillPt === 0 || agree.stats.includes(0))) return hud;
  const huds = log.filter((e) => e.kind === 'hud');
  const foreign = (
    now: number | undefined,
    value: (h: Hud) => number | null | undefined,
    read: (h: Hud) => number | undefined,
  ) => now === 0 && !huds.some((h) => value(h) != null && read(h) !== 0);
  return {
    ...hud,
    stats: hud.stats.map((v, i) =>
      foreign(
        agree.stats[i],
        (h) => h.stats[i],
        (h) => h.agree?.stats[i],
      )
        ? null
        : v,
    ),
    skillPt: foreign(
      agree.skillPt,
      (h) => h.skillPt,
      (h) => h.agree?.skillPt,
    )
      ? null
      : hud.skillPt,
  };
}

/**
 * 다시 연결한 뒤의 HUD가 열어 둔 기록과 다른 육성의 것인지(TRN-18). 끊긴 사이는 보지 못해 턴이 뒤여도 다른 육성일 수 있다.
 * 스탯 둘이 함께 줄었으면 다른 육성이다: 육성 기록 58편에서 같은 육성의 턴 쌍 3,716개 가운데 스탯이 하나라도 3% 넘게 준 것은
 * 없다. 줄지 않은 다른 육성은 여기서 모르고, 뒤의 근거로 가른다. before = 연결하기 전의 상태
 */
export function resumedAsOther(before: TrainingState, hud: Hud): 'yes' | 'unsure' | 'no' {
  const last = before.turns.filter((t) => t.turn !== UNKNOWN_TURN).at(-1);
  if (!last) return 'no';
  // 가려진 칸(agree 0)은 앞에 낸 값 그대로다: 값이 줄지 않았으면 기다릴 까닭이 없다
  const lower = last.stats.filter((v, i) => droppedStat(v, cleanStat(hud.stats[i]))).length;
  if (lower < 2) return 'no';
  // 새 기록은 턴을 알 때 연다
  return hudTurn(hud) == null ? 'unsure' : droppedTogether(last, hud, true);
}

/** 같은 육성으로 정해도 되는지: 턴을 알고, 아직 못 읽은 칸이 모두 줄었더라도 둘이 되지 않는다 */
export function settlesRun(before: TrainingState, hud: Hud): boolean {
  const last = before.turns.filter((t) => t.turn !== UNKNOWN_TURN).at(-1);
  if (!last) return true;
  if (hudTurn(hud) == null) return false;
  const read = hud.stats.map((v, i) => (hud.agree?.stats[i] === 0 ? null : cleanStat(v)));
  const unread = last.stats.filter((v, i) => v != null && read[i] == null).length;
  const lower = last.stats.filter((v, i) => droppedStat(v, read[i] ?? null)).length;
  return lower + unread < 2;
}

/** 이 육성의 마지막 턴이거나 그 뒤의 HUD인지(하던 육성이 이어짐). 시기를 못 읽었으면 아니라고 한다 */
export function isLaterTurn(state: TrainingState, hud: Hud): boolean {
  const last = state.turns.filter((t) => t.turn !== UNKNOWN_TURN).at(-1);
  const turn = hudTurn(hud);
  return !!last && turn != null && turn >= last.turn;
}

/** 시작 화면 뒤에 새 육성으로 보려면 이만큼의 스탯을 읽어야 한다 */
const SAME_STATS = 3;

/** 끝낸 육성의 화면으로 보려면 이만큼의 스탯이 같아야 하고, 이만큼 다르면 다른 육성이다 */
const LEFTOVER_SAME = 2;
const LEFTOVER_DIFFERENT = 2;
/** 이만큼 안의 차이는 끝자리를 잘못 읽은 것일 수 있어 같은 값으로 본다 */
const nearStat = (a: number, b: number) => Math.abs(a - b) <= Math.max(2, b * 0.03);

/**
 * [새 육성 시작] 뒤에 읽은 HUD가 아직 떠 있는 끝낸 육성의 화면인지(D104, D359). 그 화면은 턴과 스탯이 그대로이고 스킬을 사면
 * Pt만 바뀐다. 한 칸은 잘못 읽었을 수 있다.
 * - 턴이 다르면 'new': 되돌아갔으면 새 육성이고, 나아갔으면 실수로 끝낸 육성을 이어서 하는 것이다
 * - 턴이 같거나 시기를 못 읽었으면 스탯으로 가른다. 덮인 칸(agree 0)은 앞에 낸 값이라 세지 않는다
 * - 'unsure' = 읽은 칸이 모자라다: 적지 말고 다음에 읽은 것으로 정한다
 */
export function leftoverHud(finished: TrainingState, hud: Hud): 'old' | 'new' | 'unsure' {
  const last = finished.turns.filter((t) => t.turn !== UNKNOWN_TURN).at(-1);
  // 견줄 값이 없으면 새 육성을 놓치지 않는 쪽
  if (!last || last.stats.filter((v) => v != null).length < LEFTOVER_SAME) return 'new';
  const turn = hudTurn(hud);
  if (turn != null && turn !== last.turn) return 'new';
  let same = 0;
  let different = 0;
  last.stats.forEach((was, i) => {
    const now = hud.agree?.stats[i] === 0 ? null : cleanStat(hud.stats[i]);
    if (was == null || now == null) return;
    if (nearStat(now, was)) same++;
    else different++;
  });
  if (different >= LEFTOVER_DIFFERENT) return 'new';
  return same >= LEFTOVER_SAME ? 'old' : 'unsure';
}
