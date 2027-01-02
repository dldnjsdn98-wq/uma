/**
 * 스킬 화면의 '현재 스킬 Pt'(B13)에서 산 뒤의 값만 가려낸다. 게임은 고르기만 한 스킬의 몫도 바로 빼고, [리셋]하거나 그냥 나가면 되돌린다.
 * 그래서 '스킬 획득 완료' 뒤에 읽은 것만 쓴다. 그 뒤에 또 고르면 더 작게 보이므로, 사기 전에 고른 화면에서 본 '남을 값'보다 작은 것은
 * 쓰지 않는다. 남을 값을 못 봤으면 어느 것이 산 뒤의 값인지 몰라 아무것도 쓰지 않는다.
 *
 * 사지 않았어도 쓰는 것은 하나다(D503): 결승의 보상처럼 육성 화면을 거치지 않고 Pt가 올랐을 때, 들어와서 고르기 전에 읽은 값
 */
import type { ScreenKind } from '@uma/schema/capture';

/** 스킬 화면과 그 위의 창. 확인·완료 창은 'other'이고, 패널에 덮이면 서포트 상세로 보이기도 한다(`training-learned.ts`) */
const SKILL_SCREENS: readonly ScreenKind[] = ['training-skills', 'other', 'support-detail'];
/** 스킬 화면을 떠난 것이 확실한 화면 */
export const leavesSkills = (kind: ScreenKind) => !SKILL_SCREENS.includes(kind);

/** @param link 지금 기록과 연결. 달라지면 처음부터 다시 본다 */
export function learnedPtWatch(link: () => string) {
  /** 마지막으로 산 뒤 고른 것이 없을 때의 값(아는 만큼)과 마지막으로 읽은 값. 둘이 다르면 고른 것이 있다 */
  let top: number | null = null;
  let last: number | null = null;
  /** 마지막 구매. under = 사기 전의 값(사면 이보다 작다. 모르면 null), left = 사고 나면 남을 값(못 봤으면 null), best = 산 뒤에 읽은 가장 큰 값, sent = 돌려준 값 */
  let bought: {
    batch: string;
    under: number | null;
    left: number | null;
    best: number;
    sent: number | null;
  } | null = null;
  /** 들어와 처음 읽은, 고르기 전의 값. out = 아직 다른 화면을 보고 있다, null = 모른다 */
  let entry: 'out' | number | null = null;
  let at = '';
  const clear = () => {
    top = last = bought = entry = null;
  };
  const follow = () => {
    if (at !== link()) clear();
    at = link();
  };
  return {
    clear,
    /** 다른 화면으로 나가면 다음에 읽는 값이 고르기 전인지 알 수 없다 */
    screen(kind: ScreenKind) {
      follow();
      if (!leavesSkills(kind)) return;
      clear();
      entry = 'out';
    },
    /** '스킬 획득 완료' 창의 스킬 하나. batch = 그 창. 여럿을 사면 같은 batch로 이어서 온다 */
    learned(batch: string) {
      follow();
      if (bought?.batch === batch) return;
      const left = top != null && last != null && last < top ? last : null;
      bought = { batch, under: top, left, best: 0, sent: null };
      // 이어서 고르면 여기서부터 준다
      top = left;
      last = null;
    },
    /** 스킬 화면인데 값을 못 읽었다. 그동안 고른 것이 바뀌었을 수 있어, 앞에서 읽은 값을 남을 값으로 쓰지 않는다 */
    unread() {
      last = null;
      if (entry === 'out') entry = null;
    },
    /**
     * 읽은 값을 받아, 기록에 새로 적을 값이 있으면 돌려준다. ready = 지금 기록에 적어도 된다
     * @param known 지금 기록의 스킬 Pt. 이 육성마의 화면으로 확인하지 못했거나 고른 줄이 있을 수 있으면 null(오른 값을 쓰지 않는다)
     */
    read(pt: number, ready: boolean, known: number | null): number | null {
      follow();
      // 사기 전보다 작지 않으면 이 육성의 산 뒤의 값이 아니다. 남의 화면일 수 있어 견주는 값으로도 쓰지 않는다
      if (bought?.under != null && pt >= bought.under) {
        last = null;
        return null;
      }
      // 고르면 줄기만 한다: 더 큰 값이 나왔으면 처음 값이 고르기 전의 것이 아니었다
      if (entry === 'out') entry = pt;
      else if (entry != null && pt > entry) entry = null;
      top = Math.max(top ?? pt, pt);
      last = pt;
      if (!bought) {
        return ready && pt === entry && known != null && pt > known ? pt : null;
      }
      if (bought.left == null || pt < bought.left) return null;
      bought.best = Math.max(bought.best, pt);
      if (!ready || bought.best === bought.sent) return null;
      return (bought.sent = bought.best);
    },
  };
}
