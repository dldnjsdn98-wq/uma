import type { ComponentChildren, VNode } from 'preact';
import { cloneElement } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { pushLayer } from './layers.ts';
import { useUniqueId } from './uid.ts';

export interface PopoverProps {
  /** 여닫는 버튼 하나. aria-expanded·aria-controls를 붙여 준다 */
  trigger: VNode;
  children: ComponentChildren | ((close: () => void) => ComponentChildren);
  /** 오른쪽 끝에 맞춘다 */
  align?: 'start' | 'end';
  label?: string;
}

/** 버튼 아래에 뜨는 작은 패널(메뉴·빠른 설정). 바깥을 누르거나 ESC로 닫힌다. */
export function Popover({ trigger, children, align = 'start', label }: PopoverProps) {
  const id = useUniqueId();
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);

  useLayoutEffect(() => {
    if (!open) return;
    return pushLayer({
      panel,
      modal: false,
      onEscape: () => {
        setOpen(false);
        anchor.current?.querySelector<HTMLElement>('[aria-controls]')?.focus();
      },
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // target이 아니라 경로로 본다(Shadow DOM, HelpIcon과 같음)
    const onDown = (e: PointerEvent) => {
      if (anchor.current && !e.composedPath().includes(anchor.current)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  return (
    <span ref={anchor} class="uma-popover-anchor">
      {cloneElement(trigger, {
        'aria-expanded': open,
        'aria-controls': id,
        'aria-haspopup': 'dialog',
        onClick: () => setOpen((o) => !o),
      })}
      {open && (
        <div
          ref={panel}
          id={id}
          role="dialog"
          aria-label={label}
          class={`uma-popover uma-glass${align === 'end' ? ' uma-popover--end' : ''}`}
        >
          {typeof children === 'function' ? children(close) : children}
        </div>
      )}
    </span>
  );
}
