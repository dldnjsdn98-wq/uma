/**
 * 터치 기기에서 검색 결과가 화면 키보드에 가리지 않게 한다(D135).
 * 키보드가 뜨면 보이는 높이가 줄어, 화면 아래쪽 칸은 결과가 한두 줄만 남는다. 칸을 위로 올리고 목록을 남은 자리에 맞춘다.
 */

/** 이만큼은 보여야 고를 수 있다 */
const MIN_ROWS = 4;
/** 목록 아래와 위쪽 끝에 띄울 거리 */
const EDGE = 8;
/** 칸을 올려도 되도록 남겨 둘 이름표 한 줄 */
const LABEL = 28;

interface Span {
  top: number;
  bottom: number;
}

/** 칸을 위로 올릴 거리(px). 네 줄이 보이면 0. 순수 함수 */
export function revealShift(input: Span, list: Span, row: number, view: Span): number {
  const height = list.bottom - list.top;
  const need = Math.min(height, MIN_ROWS * row) + EDGE;
  const room = view.bottom - list.top;
  if (room >= need) return 0;
  // 올리는 김에 목록이 다 보이게 하되 이름표는 남긴다. 그래도 네 줄이 안 되면 이름표 자리까지 쓴다
  const whole = Math.min(height + EDGE - room, input.top - view.top - LABEL);
  const least = Math.min(need - room, input.top - view.top - EDGE);
  return Math.max(0, whole, least);
}

/** el을 세로로 스크롤하는 가장 가까운 칸. 없으면 null(문서) */
function scrollerOf(el: Element): Element | null {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement)
    if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  return null;
}

/** 목록이 놓일 수 있는 위아래 끝: 키보드를 뺀 화면에서 스크롤 칸 밖이나 셸의 고정 막대가 가린 곳을 뺀다 */
function viewOf(scroller: Element | null): Span {
  const vv = window.visualViewport;
  const top = vv?.offsetTop ?? 0;
  const bottom = top + (vv?.height ?? window.innerHeight);
  const rect = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
  const box = scroller?.getBoundingClientRect();
  if (box) return { top: Math.max(top, box.top), bottom: Math.min(bottom, box.bottom) };
  const tabs = rect('.uma-shell-tabs');
  return {
    top: Math.max(top, rect('.uma-shell-top')?.bottom ?? 0),
    bottom: tabs?.height ? Math.min(bottom, tabs.top) : bottom,
  };
}

const touch = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/** 칸을 올리고 목록 높이를 남은 자리에 맞춘다. 마우스를 쓰는 기기에서는 아무것도 하지 않는다 */
export function revealList(input: HTMLElement, list: HTMLElement): void {
  if (!touch()) return;
  list.style.maxHeight = '';
  const scroller = scrollerOf(input);
  const view = viewOf(scroller);
  const row = list.firstElementChild?.getBoundingClientRect().height ?? 0;
  const shift = revealShift(input.getBoundingClientRect(), list.getBoundingClientRect(), row, view);
  if (shift) (scroller ?? window).scrollBy({ top: shift, behavior: 'instant' });
  // 목록 끝까지 스크롤해 볼 수 있게 한다. 자리가 아주 좁아도 두 줄은 둔다
  const { top, bottom } = list.getBoundingClientRect();
  if (bottom > view.bottom - EDGE)
    list.style.maxHeight = `${Math.max(2 * row, view.bottom - EDGE - top)}px`;
}
