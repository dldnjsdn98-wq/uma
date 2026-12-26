/**
 * 눌러 본 훈련을 어느 턴에 적을지 정한다(D240). 훈련과 턴 글자는 따로 읽히고 어느 것이 먼저 올지 정해져 있지 않으므로,
 * 프레임을 다 처리한 뒤 그때의 턴에 적는다. 바로 적으면 앞 턴의 기록을 새 턴의 훈련이 덮는다
 */
import type { ScreenKind, TrainingCover } from '@uma/capture';

export function menuTurnQueue<T>() {
  let items: T[] = [];
  /** 패널이 턴 글자를 덮은 채 메뉴를 나왔다: 턴을 다시 읽을 때까지 지금 턴을 모른다 */
  let lost = false;
  return {
    add: (x: T) => void items.push(x),
    size: () => items.length,
    /** 메뉴를 나와 있다. 턴을 읽을 수 없으면 턴이 지났을 수 있어, 들고 있던 것은 어느 턴의 것인지 모른다 */
    left(readable: boolean) {
      if (!readable) items = [];
      lost = !readable;
    },
    /** 다른 턴을 새로 읽었다 */
    turnRead: () => void (lost = false),
    /** 프레임 하나를 다 처리했다. 돌려주는 것: 지금 턴의 것으로 적을 훈련 */
    frame(kind: ScreenKind, on: TrainingCover): T[] {
      if (kind === 'training-hud') lost &&= !!on;
      // 가린 것 없이 다른 화면을 봤다: 훈련을 하러 나갔을 수 있다
      else if (lost && !on) items = [];
      if (lost) return [];
      const out = items;
      items = [];
      return out;
    },
  };
}
