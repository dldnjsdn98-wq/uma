/** 화면 위 `목표` 칸(TRN-13 4단계)과 메인의 건설 Pt(D385)를 같은 턴 안에서 잇는다 */
import type { HudGoal, IslandMain } from '@uma/schema/capture';

/** 같은 턴의 목표 칸: 못 읽은 항목만 앞의 값으로 채운다. 상태가 바뀌었으면 앞의 팬 수는 쓰지 않는다 */
export function mergeGoal(now: HudGoal | undefined, prev: HudGoal | undefined): { goal?: HudGoal } {
  if (!now) return prev ? { goal: prev } : {};
  const status = now.status ?? prev?.status ?? null;
  const fansLeft = now.fansLeft ?? (status === prev?.status ? prev?.fansLeft : null) ?? null;
  return {
    goal: {
      text: now.text ?? prev?.text ?? null,
      status,
      fansLeft: status === 'short' ? fansLeft : null,
    },
  };
}

/** 같은 턴의 건설 Pt: 훈련 메뉴에서는 칸이 없어 메인에서 읽은 것을 둔다. 남은 양은 어디까지인지(goal)와 짝이다 */
export function mergeIsland(
  now: IslandMain | undefined,
  prev: IslandMain | undefined,
): { islandMain?: IslandMain } {
  if (!now || !prev) return now || prev ? { islandMain: (now ?? prev)! } : {};
  const { left, goal } = now.left == null && !now.done ? prev : now;
  return {
    islandMain: { left, goal, done: now.done, raceGain: now.raceGain ?? prev.raceGain },
  };
}
