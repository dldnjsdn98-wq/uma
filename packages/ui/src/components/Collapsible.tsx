import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { Icon } from './Icon.tsx';
import { useUniqueId } from './uid.ts';

export interface CollapsibleProps {
  /** 보통 '고급' */
  title: string;
  children: ComponentChildren;
  defaultOpen?: boolean;
  /** 제어형으로 쓸 때 */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/** 접이식 영역: 고급 설정(가중치·탐색 시간 등)은 여기에 넣고 기본은 닫는다(docs/05 2장). */
export function Collapsible({
  title,
  children,
  defaultOpen = false,
  open,
  onOpenChange,
}: CollapsibleProps) {
  const id = useUniqueId();
  const [inner, setInner] = useState(defaultOpen);
  const isOpen = open ?? inner;
  const toggle = () => {
    setInner(!isOpen);
    onOpenChange?.(!isOpen);
  };
  return (
    <div class="uma-collapsible">
      <button
        type="button"
        class="uma-collapsible__trigger"
        aria-expanded={isOpen}
        aria-controls={`${id}-body`}
        onClick={toggle}
      >
        <span style={{ flex: 1 }}>{title}</span>
        <Icon name="chevron-down" />
      </button>
      <div id={`${id}-body`} class="uma-collapsible__body" hidden={!isOpen}>
        {isOpen && children}
      </div>
    </div>
  );
}
