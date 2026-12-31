import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { placeBubble } from './place-bubble.ts';

export interface BubbleProps {
  id: string;
  open: boolean;
  placement: 'top' | 'bottom';
  children: ComponentChildren;
}

/** 속성만 붙이고 열 수 없으면 계속 숨어 있으므로, 여는 함수가 있을 때만 쓴다 */
const canPopover = () => typeof HTMLElement.prototype.showPopover === 'function';

/** 부모 요소(대상) 곁의 화면 안으로 옮긴다 */
function place(el: HTMLElement, prefer: 'top' | 'bottom') {
  const { clientWidth } = el.ownerDocument.documentElement; // 세로 스크롤 막대를 뺀 폭
  // 원점에 두고 재면 fixed의 기준이 화면이 아닐 때(조상에 transform)도 그 차이를 뺄 수 있다
  el.style.left = '0px';
  el.style.top = '0px';
  const origin = el.getBoundingClientRect();
  const { left, top } = placeBubble(
    el.parentElement!.getBoundingClientRect(),
    origin,
    { width: clientWidth, height: window.innerHeight },
    prefer,
  );
  el.style.left = `${left - origin.left}px`;
  el.style.top = `${top - origin.top}px`;
}

/**
 * `Tooltip`과 `HelpIcon`의 말풍선. 바로 위 부모가 대상이다.
 * 브라우저의 맨 위 층(Popover API)에 띄워 서랍·표처럼 넘친 부분을 숨기는 칸에서도 잘리지 않는다.
 * 그 API가 없는 브라우저에서는 `position: fixed`로만 뜬다.
 */
export function Bubble({ id, open, placement, children }: BubbleProps) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    if (el.hasAttribute('popover')) el.showPopover();
    const update = () => place(el, placement);
    // 스크롤 사건은 Shadow DOM 밖으로 나오지 않아 그 뿌리에서도 듣는다(확장 패널)
    const targets = new Set<EventTarget>([window, el.getRootNode()]);
    for (const t of targets) t.addEventListener('scroll', update, { capture: true, passive: true });
    window.addEventListener('resize', update);
    // 대상이 화면이나 스크롤 칸 밖으로 나가면 숨긴다. 맨 위 층에 있어 그대로 두면 화면 끝에 남는다
    const seen =
      typeof IntersectionObserver === 'undefined'
        ? undefined
        : new IntersectionObserver((entries) => {
            el.style.visibility = entries.at(-1)!.isIntersecting ? '' : 'hidden';
          });
    seen?.observe(el.parentElement!);
    return () => {
      for (const t of targets) t.removeEventListener('scroll', update, { capture: true });
      window.removeEventListener('resize', update);
      seen?.disconnect();
      el.style.visibility = '';
      if (el.hasAttribute('popover')) el.hidePopover();
    };
  }, [open, placement]);

  // 열린 동안 내용이 바뀌면 크기도 바뀌므로 그릴 때마다 다시 맞춘다(위 effect가 띄운 뒤에 돈다)
  useLayoutEffect(() => {
    if (open && ref.current) place(ref.current, placement);
  });

  return (
    <span
      ref={ref}
      id={id}
      role="tooltip"
      class="uma-tooltip"
      popover={canPopover() ? 'manual' : undefined}
      hidden={!open}
    >
      {children}
    </span>
  );
}
