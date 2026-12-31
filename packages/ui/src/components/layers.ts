import { signal, type ReadonlySignal } from '@preact/signals';
import type { RefObject } from 'preact';
import type { Box } from './toast-placement.ts';

/**
 * 떠 있는 층(대화상자·드로어·팝오버·명령 팔레트) 스택.
 * ESC는 맨 위 층만 처리하고, modal 층은 Tab 포커스를 안에 가둔다.
 */
export interface Layer {
  panel: RefObject<HTMLElement>;
  onEscape: () => void;
  /** true면 포커스를 가둔다(대화상자). 드로어·팝오버는 false */
  modal: boolean;
  /** true면 토스트가 이 패널을 피해 뜬다(대화상자·드로어). 잠깐 뜨는 팝오버·팔레트는 생략 */
  avoid?: boolean;
}

const stack: Layer[] = [];
const version = signal(0);

/** 층이 열리거나 닫힐 때마다 바뀌는 값. 읽는 컴포넌트는 그때 다시 그려진다(토스트 자리 계산) */
export const layerVersion: ReadonlySignal<number> = version;

/** 변환(애니메이션)을 빼고 잰 요소의 화면 상자. 열리며 미끄러지는 중에도 최종 자리를 준다 */
function layoutBox(el: HTMLElement): Box {
  let left = 0;
  let top = 0;
  for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) {
    left += n.offsetLeft;
    top += n.offsetTop;
  }
  return { left, top, right: left + el.offsetWidth, bottom: top + el.offsetHeight };
}

/** 토스트가 피해야 할 열린 패널(avoid 층)의 상자들 */
export function avoidBoxes(): Box[] {
  return stack.flatMap((l) => (l.avoid && l.panel.current ? [layoutBox(l.panel.current)] : []));
}

const FOCUSABLE =
  'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

export function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => !el.hasAttribute('inert') && el.getAttribute('aria-hidden') !== 'true',
  );
}

/**
 * 층이 열릴 때 본문에서 포커스를 받을 요소. 첫 포커스 가능 요소가 접힌 아래에 있으면 그리로 옮기는 순간 본문이
 * 내려가 앞 내용을 건너뛰므로, 본문 자신(tabIndex=-1)을 준다. 맨 위에서 열리고 방향키로 바로 읽어 내려갈 수 있다.
 * 포커스 가능 요소가 없으면 undefined.
 * 도움말(ⓘ)은 건너뛴다: 포커스를 받으면 말풍선이 저절로 열린다
 */
export function initialFocusIn(body: HTMLElement | null | undefined): HTMLElement | undefined {
  const first = body ? focusables(body).find((el) => !el.matches('.uma-help')) : undefined;
  if (!body || !first) return undefined;
  const below = first.getBoundingClientRect().bottom > body.getBoundingClientRect().bottom;
  return below ? body : first;
}

/**
 * 배경(어두운 바탕)을 누를 때 부른다. 브라우저는 mousedown 뒤에 누른 자리로 포커스를 옮기는데, 배경은 포커스를
 * 받지 못해 body로 간다. 그대로 두면 층이 닫히며 연 단추로 돌려준 포커스가 사라진다(D160). 그 기본 동작만 막는다.
 */
export function keepFocus(e: MouseEvent): void {
  if (e.target === e.currentTarget) e.preventDefault();
}

/** 열린 층 개수(테스트·디버그용) */
export function openLayerCount(): number {
  return stack.length;
}

/** 이 패널이 맨 위 층인지. 문서에서 키를 듣는 층은 가려져 있을 때 듣지 않아야 한다 */
export function isTopLayer(panel: Element | null | undefined): boolean {
  return !!panel && stack[stack.length - 1]?.panel.current === panel;
}

let listening = false;

/**
 * ESC는 버블 단계에서 듣는다: 층 안 컴포넌트(검색어 지우기, 선택기 닫기 등)가 먼저 처리하고
 * preventDefault로 알리면 층은 닫지 않는다. 그래서 층 안 컴포넌트는 ESC가 아닌 키만 막아야 한다.
 */
function onEscapeKey(e: KeyboardEvent) {
  const top = stack[stack.length - 1];
  if (!top || e.defaultPrevented || e.key !== 'Escape') return;
  e.preventDefault();
  top.onEscape();
}

/** Tab 가두기는 캡처 단계에서 한다(안쪽 컴포넌트가 전파를 막아도 포커스가 새지 않게) */
function onTabKey(e: KeyboardEvent) {
  const top = stack[stack.length - 1];
  if (!top || e.key !== 'Tab') return;
  if (top.modal) {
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
    // 첫 요소 앞(패널·본문 자신)에 있어도 뒤로 가면 밖으로 나가므로 끝으로 돌린다
    const atStart =
      !inside ||
      active === first ||
      !!(active.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (e.shiftKey && atStart) {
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
const BACK_EVENT = 'uma:back';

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
    document.addEventListener('keydown', onEscapeKey);
    document.addEventListener('keydown', onTabKey, true);
    document.addEventListener('focusin', onFocusIn);
    window.addEventListener(BACK_EVENT, onBack);
  }
  stack.push(layer);
  version.value++;
  return () => {
    const i = stack.indexOf(layer);
    if (i >= 0) {
      stack.splice(i, 1);
      version.value++;
    }
  };
}
