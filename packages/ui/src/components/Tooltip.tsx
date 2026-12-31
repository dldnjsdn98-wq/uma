import type { ComponentChildren, VNode } from 'preact';
import { cloneElement } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Bubble } from './Bubble.tsx';
import { Icon } from './Icon.tsx';
import { useUniqueId } from './uid.ts';

export interface TooltipProps {
  /** 툴팁 내용(짧게) */
  content: ComponentChildren;
  /** 툴팁을 붙일 요소 하나(포커스 가능한 요소여야 키보드로도 보인다) */
  children: VNode;
  /** 먼저 열어 볼 쪽. 자리가 없으면 반대쪽에 열린다 */
  placement?: 'top' | 'bottom';
}

/**
 * 마우스를 올리거나 포커스하면 보이는 짧은 설명. 대상에 aria-describedby를 붙인다.
 * 폰에서는 터치로 읽을 수 없다. 버튼에 덧붙이는 말이나 다른 곳에도 있는 내용에만 쓰고,
 * 여기에만 있는 설명은 `HelpIcon`으로 둔다.
 */
export function Tooltip({ content, children, placement = 'top' }: TooltipProps) {
  const id = useUniqueId();
  const [open, setOpen] = useState(false);
  const show = () => setOpen(true);
  const hide = () => setOpen(false);
  return (
    <span
      class="uma-tooltip-anchor"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocusIn={show}
      onFocusOut={hide}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.preventDefault();
          e.stopPropagation();
          hide();
        }
      }}
    >
      {cloneElement(children, { 'aria-describedby': id })}
      <Bubble id={id} open={open} placement={placement}>
        {content}
      </Bubble>
    </span>
  );
}

export interface HelpIconProps {
  /** 도움말 내용. 긴 설명문 대신 이 아이콘을 쓴다. */
  children: ComponentChildren;
  /** 스크린리더용 이름. 기본 '도움말' */
  label?: string;
  /** 먼저 열어 볼 쪽. 자리가 없으면 반대쪽에 열린다 */
  placement?: 'top' | 'bottom';
}

/**
 * (?) 도움말 아이콘. 데스크톱은 마우스를 올리면, 터치 기기는 누르면 열린다. 바깥을 누르거나 ESC로 닫힌다.
 */
export function HelpIcon({ children, label = '도움말', placement = 'top' }: HelpIconProps) {
  const id = useUniqueId();
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const open = hover || pinned;

  useEffect(() => {
    if (!pinned) return;
    // target이 아니라 경로로 본다: Shadow DOM 안(확장 패널)이면 target이 바깥 요소로 바뀌어 온다
    const onPress = (e: PointerEvent) => {
      // 터치는 손을 뗄 때 본다. 스크롤하려고 댄 손가락이면 브라우저가 pointerup 대신 pointercancel을 보낸다
      if ((e.pointerType === 'touch') !== (e.type === 'pointerup')) return;
      if (ref.current && !e.composedPath().includes(ref.current)) setPinned(false);
    };
    document.addEventListener('pointerdown', onPress);
    document.addEventListener('pointerup', onPress);
    return () => {
      document.removeEventListener('pointerdown', onPress);
      document.removeEventListener('pointerup', onPress);
    };
  }, [pinned]);

  return (
    <span
      ref={ref}
      class="uma-tooltip-anchor"
      // 터치는 누르기로만 여닫는다. 브라우저가 터치 뒤에 보내는 가짜 mouseenter와 초점까지 "올려 둠"으로 보면
      // 다시 눌러도 닫히지 않는다. 그래서 마우스는 pointerType으로, 키보드 초점은 :focus-visible로 가린다
      onPointerEnter={(e) => e.pointerType !== 'touch' && setHover(true)}
      onPointerLeave={(e) => e.pointerType !== 'touch' && setHover(false)}
    >
      <button
        type="button"
        class="uma-help"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={id}
        onClick={() => setPinned((p) => !p)}
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && setHover(true)}
        onBlur={(e) => {
          setHover(false);
          // 창만 바꾸면 activeElement가 이 버튼으로 남는다. 그때는 닫지 않는다. relatedTarget이나 hasFocus()로는
          // 문서 끝에서 Tab으로 브라우저 쪽에 나간 것과 가를 수 없다(D81)
          const root = e.currentTarget.getRootNode() as Document | ShadowRoot;
          if (root.activeElement !== e.currentTarget) setPinned(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && open) {
            e.preventDefault();
            e.stopPropagation();
            setPinned(false);
            setHover(false);
          }
        }}
      >
        <Icon name="info" />
      </button>
      <Bubble id={id} open={open} placement={placement}>
        {children}
      </Bubble>
    </span>
  );
}
