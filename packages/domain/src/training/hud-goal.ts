/** 화면 위 `목표` 칸(TRN-13 4단계)을 같은 턴 안에서 잇는다 */
import type { HudGoal } from '@uma/schema/capture';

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
