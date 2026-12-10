import type { ComponentChildren, RefObject } from 'preact';
import { createPortal } from 'preact/compat';
import { useId, useLayoutEffect, useRef } from 'preact/hooks';
import { IconButton } from './Button.tsx';

/**
 * 열린 대화상자 스택. ESC와 포커스 가두기는 맨 위 대화상자만 처리한다(중첩 지원).
 */
interface StackEntry {
  id: string;
  panel: RefObject<HTMLElement>;
  onEscape: () => void;
}
const stack: StackEntry[] = [];

/** 열린 대화상자 개수(테스트·디버그용) */
export function openDialogCount(): number {
  return stack.length;
}

const FOCUSABLE =
  'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => !el.hasAttribute('inert') && el.getAttribute('aria-hidden') !== 'true',
  );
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
  if (e.key === 'Tab') {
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
  if (!panel) return;
  const target = e.target as Node | null;
  if (target && !panel.contains(target)) {
    (focusables(panel)[0] ?? panel).focus();
  }
}
function ensureListening() {
  if (listening) return;
  listening = true;
  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('focusin', onFocusIn);
}

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: ComponentChildren;
  children?: ComponentChildren;
  footer?: ComponentChildren;
  size?: 'sm' | 'md' | 'lg' | 'full';
  /** 바깥(배경)을 누르면 닫기. 기본 true */
  closeOnBackdrop?: boolean;
  /** false면 ESC·배경·닫기 버튼으로 닫을 수 없다(진행 중 작업 등) */
  dismissible?: boolean;
  /** 열릴 때 포커스할 요소. 없으면 첫 포커스 가능 요소 */
  initialFocus?: RefObject<HTMLElement>;
  /** 제목 옆에 붙는 요소(HelpIcon 등) */
  titleExtra?: ComponentChildren;
}

/**
 * 모달 대화상자. 포커스를 안에 가두고, ESC로 닫히며, 닫히면 열기 전 포커스로 돌아간다.
 * 중첩하면 맨 위 것만 ESC에 반응한다. 폰 화면에서는 아래에서 올라오는 시트로 보인다.
 */
export function Dialog(props: DialogProps) {
  if (!props.open || typeof document === 'undefined') return null;
  return createPortal(<DialogInner {...props} />, document.body);
}

function DialogInner({
  onClose,
  title,
  children,
  footer,
  size = 'md',
  closeOnBackdrop = true,
  dismissible = true,
  initialFocus,
  titleExtra,
}: DialogProps) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const dismissRef = useRef(dismissible);
  dismissRef.current = dismissible;

  // 화면에 붙자마자(그리기 전) 스택에 올린다. useEffect면 열린 직후 누른 ESC가 바깥 대화상자로 간다.
  useLayoutEffect(() => {
    ensureListening();
    const previous = document.activeElement as HTMLElement | null;
    const entry: StackEntry = {
      id,
      panel,
      onEscape: () => {
        if (dismissRef.current) closeRef.current();
      },
    };
    stack.push(entry);
    // 처음 포커스: 지정 요소 → 본문 → 아래 버튼 → 닫기 버튼(제목 옆 도움말 아이콘은 건너뜀: 툴팁이 저절로 열리지 않게)
    const p = panel.current;
    const pick = (sel: string) =>
      p?.querySelector<HTMLElement>(sel)
        ? focusables(p.querySelector<HTMLElement>(sel)!)[0]
        : undefined;
    const target =
      initialFocus?.current ??
      pick('.uma-dialog__body') ??
      pick('.uma-dialog__footer') ??
      p?.querySelector<HTMLElement>('.uma-dialog__header button[aria-label="닫기"]') ??
      p;
    target?.focus();
    return () => {
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
      if (previous && previous.isConnected) previous.focus();
    };
  }, []);

  return (
    <div
      class="uma-dialog-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && closeOnBackdrop && dismissible) onClose();
      }}
    >
      <div
        ref={panel}
        class={`uma-dialog uma-dialog--${size}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        tabIndex={-1}
      >
        <div class="uma-dialog__header">
          <h2 class="uma-dialog__title" id={`${id}-title`}>
            {title}
          </h2>
          {titleExtra}
          {dismissible && <IconButton icon="close" label="닫기" size="sm" onClick={onClose} />}
        </div>
        <div class="uma-dialog__body">{children}</div>
        {footer && <div class="uma-dialog__footer">{footer}</div>}
      </div>
    </div>
  );
}
