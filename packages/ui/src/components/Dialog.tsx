import type { ComponentChildren, RefObject } from 'preact';
import { createPortal } from 'preact/compat';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { IconButton } from './Button.tsx';

import { focusables, initialFocusIn, keepFocus, openLayerCount, pushLayer } from './layers.ts';
import { useUniqueId } from './uid.ts';

/** 열린 층(대화상자·드로어·팝오버) 개수(테스트·디버그용) */
export const openDialogCount = openLayerCount;

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: ComponentChildren;
  children?: ComponentChildren;
  footer?: ComponentChildren;
  size?: 'sm' | 'md' | 'lg';
  /** 바깥(배경)을 누르면 닫기. 기본 true */
  closeOnBackdrop?: boolean;
  /** false면 ESC·배경·닫기 버튼으로 닫을 수 없다(진행 중 작업 등) */
  dismissible?: boolean;
  /** 열릴 때 포커스할 요소. 없으면 첫 포커스 가능 요소(본문이 내려가야 보이면 본문) */
  initialFocus?: RefObject<HTMLElement>;
  /** 제목 옆에 붙는 요소(HelpIcon 등) */
  titleExtra?: ComponentChildren;
}

/**
 * 모달 대화상자 — **확인(삭제 등)과 선택기에만** 쓴다(docs/05 4장). 상세 정보는 Drawer.
 * 포커스를 안에 가두고, ESC로 닫히며, 닫히면 열기 전 포커스로 돌아간다.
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
  const id = useUniqueId();
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const dismissRef = useRef(dismissible);
  dismissRef.current = dismissible;

  // 화면에 붙자마자(그리기 전) 스택에 올린다. useEffect면 열린 직후 누른 ESC가 바깥 대화상자로 간다.
  useLayoutEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const pop = pushLayer({
      panel,
      modal: true,
      avoid: true,
      onEscape: () => {
        if (dismissRef.current) closeRef.current();
      },
    });
    // 처음 포커스: 지정 요소 → 본문 → 아래 버튼 → 닫기 버튼(제목 옆 도움말 아이콘은 건너뜀: 툴팁이 저절로 열리지 않게)
    const p = panel.current;
    const footerEl = p?.querySelector<HTMLElement>('.uma-dialog__footer');
    const target =
      initialFocus?.current ??
      initialFocusIn(p?.querySelector<HTMLElement>('.uma-dialog__body')) ??
      (footerEl && focusables(footerEl)[0]) ??
      p?.querySelector<HTMLElement>('.uma-dialog__header button[aria-label="닫기"]') ??
      p;
    target?.focus();
    return () => {
      pop();
      if (previous && previous.isConnected) previous.focus();
    };
  }, []);

  return (
    <div
      class="uma-dialog-backdrop"
      onMouseDown={(e) => {
        keepFocus(e);
        if (e.target === e.currentTarget && closeOnBackdrop && dismissible) onClose();
      }}
    >
      <div
        ref={panel}
        class={`uma-dialog uma-dialog--${size} uma-glass`}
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
        <div class="uma-dialog__body" tabIndex={-1}>
          {children}
        </div>
        {footer && <div class="uma-dialog__footer">{footer}</div>}
      </div>
    </div>
  );
}
