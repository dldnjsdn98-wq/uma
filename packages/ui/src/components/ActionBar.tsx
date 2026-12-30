import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';

export interface ActionBarProps {
  /** 주요 버튼 1개(`<Button variant="primary" size="lg" block>`). 다른 선택이 있으면 하나 더 */
  children: ComponentChildren;
  /** 버튼 위 한 줄(고른 것 요약 등). 없어도 뜻이 통하면 넣지 않는다 */
  note?: ComponentChildren;
}

const ATTR = 'data-action-bar';
const HEIGHT = '--uma-action-bar-h';
let count = 0;

/**
 * 화면 아래에 붙은 버튼 띠(유리, docs/05 4장). 고르기처럼 할 일이 하나인 화면에서 페이지의 마지막에 둔다.
 * - 폰: 화면 맨 아래에 붙고, 있는 동안 하단 탭은 비킨다. 그래서 뒤로 갈 길이 있는 화면에서만 쓴다.
 *   하단 탭으로 바로 오는 화면은 주요 버튼을 핵심 패널 안에 둔다
 * - 넓은 화면: 본문 끝에 떠서 본문 폭만 쓴다
 *
 * 본문과 토스트가 띠에 가리지 않게 높이를 재서 자리를 비운다(글자를 키워 버튼이 높아져도 맞는다).
 */
export function ActionBar({ children, note }: ActionBarProps) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    if (count++ === 0) root.setAttribute(ATTR, '');
    const measure = () => root.style.setProperty(HEIGHT, `${el.offsetHeight}px`);
    measure();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      if (--count > 0) return;
      root.removeAttribute(ATTR);
      root.style.removeProperty(HEIGHT);
    };
  }, []);
  return (
    <div ref={ref} class="uma-action-bar uma-glass">
      {note && <p class="uma-action-bar__note">{note}</p>}
      <div class="uma-action-bar__buttons">{children}</div>
    </div>
  );
}
