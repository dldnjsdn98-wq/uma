import type { RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';

/**
 * 결과가 무효가 돼 사라져도 그 자리의 높이를 지킨다. 아래에서 −/+를 연달아 누르거나 영역을 고칠 때
 * 버튼이 밀려 올라가 다른 것을 누르지 않게. 새 결과가 나오면 새 높이로, `hold`가 아니면 놓는다.
 */
export function useHeldSpace(
  shown: boolean,
  hold: boolean,
): { ref: RefObject<HTMLDivElement>; style?: { minHeight: string } } {
  const ref = useRef<HTMLDivElement>(null);
  const height = useRef(0);
  useLayoutEffect(() => {
    if (!shown || !ref.current) return;
    // 그림이 늦게 떠도 마지막 높이를 안다
    const el = ref.current;
    const note = () => (height.current = el.offsetHeight);
    note();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(note);
    watch.observe(el);
    return () => watch.disconnect();
  }, [shown]);
  return !shown && hold && height.current
    ? { ref, style: { minHeight: `${height.current}px` } }
    : { ref };
}
