import type { RefObject } from 'preact';

/**
 * 떠 있는 층(대화상자·드로어·팝오버·명령 팔레트) 스택.
 * ESC는 맨 위 층만 처리하고, modal 층은 Tab 포커스를 안에 가둔다.
 */
export interface Layer {
  panel: RefObject<HTMLElement>;
  onEscape: () => void;
  /** true면 포커스를 가둔다(대화상자). 드로어·팝오버는 false */
  modal: boolean;
}

const stack: Layer[] = [];

export const FOCUSABLE =
  'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

export function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => !el.hasAttribute('inert') && el.getAttribute('aria-hidden') !== 'true',
  );
}

/** 열린 층 개수(테스트·디버그용) */
export function openLayerCount(): number {
  return stack.length;
}

let listening = false;

function onKeyDown(e: KeyboardEvent) {
  const top = stack[stack.length - 1];
  if (!top) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    top.onEscape();
    return;
  }
  if (e.key === 'Tab' && top.modal) {
    const panel = top.panel.current;
    if (!panel) return;
    const items = focusables(panel);
    if (items.length === 0) {
      e.preventDefault();
      panel.focus();
      return;
    }
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const active = document.activeElement as HTMLElement | null;
    const inside = active && panel.contains(active);
    if (e.shiftKey && (active === first || !inside)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !inside)) {
      e.preventDefault();
      first.focus();
    }
  }
}

function onFocusIn(e: FocusEvent) {
  const top = stack[stack.length - 1];
  const panel = top?.panel.current;
  if (!top?.modal || !panel) return;
  const target = e.target as Node | null;
  if (target && !panel.contains(target)) (focusables(panel)[0] ?? panel).focus();
}

/** 앱이 시스템 뒤로가기를 알리는 이벤트(안드로이드, T19). 처리하면 preventDefault로 알려 준다 */
export const BACK_EVENT = 'uma:back';

/** 시스템 뒤로가기: 떠 있는 층이 있으면 ESC처럼 맨 위 층만 닫는다(웹·데스크톱에서는 이 이벤트가 오지 않는다) */
function onBack(e: Event) {
  const top = stack[stack.length - 1];
  if (!top) return;
  e.preventDefault();
  top.onEscape();
}

/** 층을 올린다. 내리는 함수를 돌려준다. 컴포넌트에서는 useLayoutEffect 안에서 부른다. */
export function pushLayer(layer: Layer): () => void {
  if (!listening) {
    listening = true;
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('focusin', onFocusIn);
    window.addEventListener(BACK_EVENT, onBack);
  }
  stack.push(layer);
  return () => {
    const i = stack.indexOf(layer);
    if (i >= 0) stack.splice(i, 1);
  };
}
