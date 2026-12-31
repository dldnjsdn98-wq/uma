/** 말풍선 자리 계산(순수 함수). 재고 옮기는 일은 `Bubble`이 한다 */
export interface BubbleBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** 대상과 말풍선 사이 */
const GAP = 6;
/** 화면 가장자리에서 띄우는 거리 */
export const BUBBLE_EDGE = 8;

/** 끝을 넘지 않게 당긴다. 말풍선이 화면보다 크면 글이 시작하는 쪽을 보인다 */
const fit = (at: number, size: number, view: number) =>
  Math.max(BUBBLE_EDGE, Math.min(at, view - size - BUBBLE_EDGE));

/**
 * 대상 가운데에 맞추되 화면 안으로 옮긴 왼쪽 위 좌표.
 * 원하는 쪽(위·아래)에 자리가 없으면 반대쪽에, 둘 다 없으면 넓은 쪽에 둔다.
 */
export function placeBubble(
  anchor: BubbleBox,
  bubble: { width: number; height: number },
  view: { width: number; height: number },
  prefer: 'top' | 'bottom',
): { left: number; top: number } {
  const above = anchor.top - GAP - BUBBLE_EDGE;
  const below = view.height - anchor.bottom - GAP - BUBBLE_EDGE;
  const [room, other] = prefer === 'top' ? [above, below] : [below, above];
  const keep = bubble.height <= room || other <= room;
  const top = keep === (prefer === 'top') ? anchor.top - GAP - bubble.height : anchor.bottom + GAP;
  return {
    left: fit((anchor.left + anchor.right - bubble.width) / 2, bubble.width, view.width),
    top: fit(top, bubble.height, view.height),
  };
}
