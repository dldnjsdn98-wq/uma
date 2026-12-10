/**
 * 목록 안에서만 스크롤해 index번째 항목을 보이게 한다.
 * scrollIntoView는 페이지 전체를 움직여서(처음 그릴 때도) 쓰지 않는다.
 */
export function scrollWithin(list: HTMLElement | null, index: number): void {
  const item = list?.querySelector<HTMLElement>(`[data-index="${index}"]`);
  if (!list || !item) return;
  const top = item.offsetTop - list.offsetTop;
  const bottom = top + item.offsetHeight;
  if (top < list.scrollTop) list.scrollTop = top;
  else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
}
