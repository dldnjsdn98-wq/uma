/** 화면 좌표의 사각형(px). DOMRect와 같은 뜻의 네 변 */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * 토스트 묶음을 어디로 옮길지. default는 CSS 기본 자리(오른쪽 아래, 폰은 아래 내비 위).
 * left: 가리는 패널 왼쪽으로 비킨다(right = 화면 오른쪽 끝에서 띄울 거리).
 * above: 패널 위로 올린다(bottom = 화면 아래 끝에서 띄울 거리). top: 화면 위쪽에 붙인다.
 */
export type ToastPlacement =
  | { kind: 'default' }
  | { kind: 'left'; right: number }
  | { kind: 'above'; bottom: number }
  | { kind: 'top'; top: number };

const overlaps = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * 열린 대화상자·드로어(obstacles)를 가리지 않는 토스트 자리를 고른다. 순수 함수.
 * 기본 자리 → 패널 왼쪽 → 패널 위 → 화면 위쪽 순으로, 처음으로 아무 패널과도 겹치지 않는 자리.
 * @param toaster 기본 자리에 놓였을 때의 토스트 묶음 상자
 * @param margin 화면 가장자리·패널과 띄울 간격
 */
export function placeToaster(
  toaster: Box,
  obstacles: readonly Box[],
  viewport: { width: number; height: number },
  margin: number,
): ToastPlacement {
  const hits = obstacles.filter((o) => overlaps(toaster, o));
  if (hits.length === 0) return { kind: 'default' };
  const free = (b: Box) => !obstacles.some((o) => overlaps(b, o));
  const w = toaster.right - toaster.left;
  const h = toaster.bottom - toaster.top;

  const edge = Math.min(...hits.map((o) => o.left)) - margin;
  const beside = { ...toaster, left: edge - w, right: edge };
  if (beside.left >= margin && free(beside)) {
    return { kind: 'left', right: viewport.width - edge };
  }

  const ceiling = Math.min(...hits.map((o) => o.top)) - margin;
  const above = { ...toaster, top: ceiling - h, bottom: ceiling };
  if (above.top >= margin && free(above)) {
    return { kind: 'above', bottom: viewport.height - ceiling };
  }

  return { kind: 'top', top: margin };
}
