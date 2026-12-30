import type { ComponentChildren } from 'preact';
import { createPortal } from 'preact/compat';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { IconButton } from './Button.tsx';
import { initialFocusIn, keepFocus, pushLayer } from './layers.ts';
import { useUniqueId } from './uid.ts';

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: ComponentChildren;
  children?: ComponentChildren;
  /** 아래쪽 동작 버튼(1~2개) */
  footer?: ComponentChildren;
  /** 제목 옆 요소(배지 등) */
  titleExtra?: ComponentChildren;
  /**
   * 넓은 화면(1024px 이상)에서 본문 옆에 붙는 패널로 띄운다: 본문(.uma-shell-main) 폭을 줄여
   * 목록을 가리지 않는다. 좁은 화면에서는 기본처럼 겹쳐 뜬다. 기본 false
   */
  docked?: boolean;
}

/**
 * 상세 패널(docs/05 4장): 항목을 고르면 오른쪽에 뜬다. 본문을 가리지 않는 비모달이라
 * 목록을 계속 보며 다른 항목을 고를 수 있다. 본문은 맨 위에서 열린다. ESC로 닫히고 닫히면 포커스가 돌아간다.
 * 폰 화면에서는 아래 시트(배경 어둡게)로 보인다.
 */
export function Drawer(props: DrawerProps) {
  if (!props.open || typeof document === 'undefined') return null;
  return createPortal(<DrawerInner {...props} />, document.body);
}

const DOCKED_ATTR = 'data-drawer-docked';
let dockedCount = 0;

function DrawerInner({ onClose, title, children, footer, titleExtra, docked }: DrawerProps) {
  const id = useUniqueId();
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const pop = pushLayer({ panel, modal: false, avoid: true, onEscape: () => closeRef.current() });
    const p = panel.current;
    (initialFocusIn(p?.querySelector<HTMLElement>('.uma-drawer__body')) ?? p)?.focus();
    return () => {
      pop();
      if (previous && previous.isConnected && p?.contains(document.activeElement)) previous.focus();
    };
  }, []);

  useLayoutEffect(() => {
    if (!docked) return;
    // 열린 docked 드로어가 하나라도 있으면 본문 폭을 줄인다(html 속성 → CSS)
    if (dockedCount++ === 0) document.documentElement.setAttribute(DOCKED_ATTR, '');
    return () => {
      if (--dockedCount === 0) document.documentElement.removeAttribute(DOCKED_ATTR);
    };
  }, [docked]);

  return (
    <>
      <div class="uma-drawer-scrim" onMouseDown={keepFocus} onClick={onClose} aria-hidden="true" />
      {/* role=dialog는 <aside>(complementary)에 붙일 수 없다(axe aria-allowed-role) */}
      <div
        ref={panel}
        class={`uma-drawer uma-glass${docked ? ' uma-drawer--docked' : ''}`}
        role="dialog"
        aria-labelledby={`${id}-title`}
        tabIndex={-1}
      >
        <div class="uma-drawer__header">
          <h2 class="uma-drawer__title" id={`${id}-title`}>
            {title}
          </h2>
          {titleExtra}
          <IconButton icon="close" label="닫기" size="sm" onClick={onClose} />
        </div>
        <div class="uma-drawer__body" tabIndex={-1}>
          {children}
        </div>
        {footer && <div class="uma-drawer__footer">{footer}</div>}
      </div>
    </>
  );
}
