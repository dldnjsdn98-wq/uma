import type { ComponentChildren } from 'preact';
import { createPortal } from 'preact/compat';
import { useId, useLayoutEffect, useRef } from 'preact/hooks';
import { IconButton } from './Button.tsx';
import { focusables, pushLayer } from './layers.ts';

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: ComponentChildren;
  children?: ComponentChildren;
  /** 아래쪽 동작 버튼(1~2개) */
  footer?: ComponentChildren;
  /** 제목 옆 요소(배지 등) */
  titleExtra?: ComponentChildren;
}

/**
 * 상세 패널(docs/05 4장): 항목을 고르면 오른쪽에 뜬다. 본문을 가리지 않는 비모달이라
 * 목록을 계속 보며 다른 항목을 고를 수 있다. ESC로 닫히고 닫히면 포커스가 돌아간다.
 * 폰 화면에서는 아래 시트(배경 어둡게)로 보인다.
 */
export function Drawer(props: DrawerProps) {
  if (!props.open || typeof document === 'undefined') return null;
  return createPortal(<DrawerInner {...props} />, document.body);
}

function DrawerInner({ onClose, title, children, footer, titleExtra }: DrawerProps) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const pop = pushLayer({ panel, modal: false, onEscape: () => closeRef.current() });
    const p = panel.current;
    const body = p?.querySelector<HTMLElement>('.uma-drawer__body');
    ((body && focusables(body)[0]) ?? p)?.focus();
    return () => {
      pop();
      if (previous && previous.isConnected && p?.contains(document.activeElement)) previous.focus();
    };
  }, []);

  return (
    <>
      <div class="uma-drawer-scrim" onClick={onClose} aria-hidden="true" />
      <aside
        ref={panel}
        class="uma-drawer"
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
        <div class="uma-drawer__body">{children}</div>
        {footer && <div class="uma-drawer__footer">{footer}</div>}
      </aside>
    </>
  );
}
