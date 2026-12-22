/**
 * 육성 세션 상태(TRN-01~06): **이벤트 소싱**. 인식 결과와 사용자 수정을 모두 기록(entry)으로 남기고,
 * 상태는 기록을 처음부터 다시 접어서(replay) 만든다. 그래서 인식이 늦거나 틀려도 기록을 고치면(거절·수정)
 * 언제든 같은 상태로 돌아온다.
 *
 * 규칙
 * - 모든 기록은 key를 가진다. 같은 key의 자동 기록이 다시 오면 **갱신**이다(표가 더 모인 인식 결과):
 *   처음 자리(순서)는 그대로 두고 내용만 바꾼다.
 * - `reject`는 key로 자동 기록을 무시한다(오인식). 다시 살리려면 `restore`.
 * - 힌트 Lv = 가장 최근의 절대값(스킬 화면에서 본 Lv·사용자 지정) + 그 뒤에 오른 단계 합.
 * - 이벤트 발생 체크는 기록 순서대로: 자동 인식은 켜고, 사용자 표시는 켜거나 끈다.
 * - OCR 원문은 기록에 그대로 두고, id 대조는 상태 계산 때 대조표(ctx)로 한다(데이터가 늦게 와도 다시 계산).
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
