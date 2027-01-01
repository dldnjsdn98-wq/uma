/**
 * 스킬 화면의 '현재 스킬 Pt'(B13)에서 산 뒤의 값만 가려낸다. 게임은 고르기만 한 스킬의 몫도 바로 빼고, [리셋]하거나 그냥 나가면 되돌린다.
 * 그래서 '스킬 획득 완료' 뒤에 읽은 것만 쓴다. 그 뒤에 또 고르면 더 작게 보이므로 그동안 읽은 가장 큰 값이 지금 값이다
 */
import type { ScreenKind } from '@uma/schema/capture';

/** @param link 지금 기록과 연결. 달라지면 처음부터 다시 본다 */
export function learnedPtWatch(link: () => string) {
  /** 마지막으로 산 뒤 이 화면에서 읽은 가장 큰 값과 마지막 값. 둘이 다르면 고른 것이 있다 */
  let top: number | null = null;
  let last: number | null = null;
  /** 샀다. picked = 고른 것을 모두 사면 남을 값(고른 화면을 봤을 때만), best = 산 뒤에 읽은 가장 큰 값 */
  let bought: { picked: number | null; best: number | null } | null = null;
  let at = '';
  const clear = () => {
    top = last = bought = null;
  };
  const follow = () => {
    if (at !== link()) clear();
    at = link();
  };
  return {
    clear,
    /** 확인·완료 창은 'other'다. 다른 화면으로 나가면 다음에 읽는 값이 고르기 전인지 알 수 없다 */
    screen(kind: ScreenKind) {
      if (kind !== 'training-skills' && kind !== 'other') clear();
    },
    /** '스킬 획득 완료' 창의 스킬 하나. 여럿을 사면 이어서 온다 */
    learned() {
      follow();
      const picked = last != null && last < top! ? last : null;
      // 같은 창의 다음 스킬이면 앞에서 안 것을 둔다
      bought = {
        picked: picked ?? (bought?.best == null ? (bought?.picked ?? null) : null),
        best: null,
      };
      top = last = null;
    },
    /** 읽은 값을 받아, 기록에 적을 값이면 돌려준다 */
    read(pt: number): number | null {
      follow();
      top = Math.max(top ?? pt, pt);
      last = pt;
      // 사고 나면 남았어야 할 값보다 작으면 벌써 또 골랐다
      if (!bought || pt < (bought.picked ?? 0) || pt <= (bought.best ?? -1)) return null;
      return (bought.best = pt);
    },
  };
}
