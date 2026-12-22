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

/** 새 육성으로 보는 기준: 턴이 이만큼 이상 되돌아가고 **그리고** 스탯 합이 이 비율 아래로 떨어질 때 */
export const NEW_RUN_TURN_BACK = 3;
export const NEW_RUN_STAT_RATIO = 0.85;
/** 위 조건이 이만큼 연속한 HUD에서 맞아야 새 육성으로 넘어간다(부르는 쪽이 센다) */
export const NEW_RUN_FRAMES = 2;

/**
 * 들어온 HUD가 지금 세션과 다른(새) 육성의 근거인지. 육성 안에서 턴은 되돌아가지 않고 스탯 합은 크게 줄지 않는다.
 * 근거 하나로는 넘어가지 않는다: 턴 되돌아감 **과** 스탯 합 감소가 함께 있어야 한다(둘 중 하나를 모르면 아니다).
 * 실기기 APK 108: 새 육성을 같은 세션에 이어 적음 → 도입. APK 109: 트레이닝 화면의 남은 턴 0 오독 하나로 가짜 새 육성 → 두 근거로 좁힘
 */
export function isNewRun(
  state: TrainingState,
  hud: Extract<TrainingEntryBody, { kind: 'hud' }>,
): boolean {
  const last = state.turns.filter((t) => t.turn !== UNKNOWN_TURN).at(-1);
  if (!last) return false;
  const date = parseTrainingDate(hud.dateText, null, hud.turnsLeft);
  if (!date || date.turn > last.turn - NEW_RUN_TURN_BACK) return false;
  const sum = (v: readonly (number | null | undefined)[]) =>
    v.length === 5 && v.every((x) => x != null && x > 0)
      ? (v as number[]).reduce((a, b) => a + b, 0)
      : null;
  const before = sum(last.stats);
  const now = sum(hud.stats.map((x) => cleanStat(x)));
  return before != null && now != null && now < before * NEW_RUN_STAT_RATIO;
}
