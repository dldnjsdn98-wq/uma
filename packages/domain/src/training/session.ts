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
import { parseTrainingDate } from './text.ts';
import { cleanStat, UNKNOWN_TURN } from './turns.ts';

export * from './session-types.ts';
export * from './log.ts';
export { HINT_REPEAT_MS, replay } from './replay.ts';
export { SKILL_PT_DROP_MIN, STAT_DROP_MIN, UNKNOWN_TURN } from './turns.ts';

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

/** 새 육성으로 보는 기준: 턴이 이만큼 이상 되돌아가고 **그리고** 줄 수 없는 값이 여럿 함께 줄었을 때 */
export const NEW_RUN_TURN_BACK = 3;
/** 스탯 5종과 스킬 Pt 가운데 함께 줄어야 하는 수(그중 스탯은 둘 이상) */
export const NEW_RUN_DROPS = 3;
/** 이 비율 아래로 내려가야 줄었다고 본다(끝자리 오독은 뺀다) */
const DROPPED = 0.97;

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
export function isNewRun(
  state: TrainingState,
  hud: Extract<TrainingEntryBody, { kind: 'hud' }>,
): boolean {
  const last = state.turns.filter((t) => t.turn !== UNKNOWN_TURN).at(-1);
  if (!last) return false;
  const date = parseTrainingDate(hud.dateText, null, hud.turnsLeft);
  if (!date || date.turn > last.turn - (state.ended ? 1 : NEW_RUN_TURN_BACK)) return false;
  const dropped = (before: number | null | undefined, now: number | null | undefined) =>
    before != null && now != null && now < before * DROPPED;
  const stats = last.stats.filter((v, i) => dropped(v, cleanStat(hud.stats[i]))).length;
  return (
    stats >= 2 &&
    (state.ended || stats + Number(dropped(last.skillPt, hud.skillPt)) >= NEW_RUN_DROPS)
  );
}

/** 같은 턴으로 보려면 이만큼의 스탯을 읽어 모두 같아야 한다 */
const SAME_STATS = 3;

/**
 * 들어온 HUD가 이 육성의 마지막 턴이 그대로 이어진 것이 **분명한지**(D104): 턴이 같고, 읽은 스탯이 셋 이상이며 모두 같다.
 * 스킬을 사면 Pt만 바뀐다. 조금이라도 다르면 아니라고 한다: 새 육성의 턴을 놓치는 쪽이 더 나쁘다
 */
export function isSameTurn(
  state: TrainingState,
  hud: Extract<TrainingEntryBody, { kind: 'hud' }>,
): boolean {
  const last = state.turns.filter((t) => t.turn !== UNKNOWN_TURN).at(-1);
  if (!last || parseTrainingDate(hud.dateText, null, hud.turnsLeft)?.turn !== last.turn)
    return false;
  const pairs = last.stats.flatMap((v, i) => {
    const now = cleanStat(hud.stats[i]);
    return v != null && now != null ? [v === now] : [];
  });
  return pairs.length >= SAME_STATS && pairs.every(Boolean);
}
