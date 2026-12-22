import { useEffect, useState } from 'preact/hooks';

/** 사이드바를 기본으로 접는 창 폭(세로 태블릿·좁은 창). 폰(640px 이하)은 하단 탭이라 제외 */
const NARROW_QUERY = '(min-width: 641px) and (max-width: 1023px)';

function useNarrowWindow(): boolean {
  const mq = () => (typeof matchMedia === 'function' ? matchMedia(NARROW_QUERY) : null);
  const [narrow, setNarrow] = useState(() => mq()?.matches ?? false);
  useEffect(() => {
    const m = mq();
    if (!m) return;
    const on = () => setNarrow(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return narrow;
}

/**
 * 사이드바를 접을지와 접기 버튼 동작.
 * 좁은 창(세로 태블릿 등 641~1023px)에서는 본문 폭을 위해 기본으로 접는다. 여기서 편 것은
 * 저장하지 않는다(넓은 창에서 고른 값을 덮지 않게).
 */
export function useSidebar(
  savedCollapsed: boolean,
  saveCollapsed: (collapsed: boolean) => void,
): { collapsed: boolean; toggle: () => void } {
  const narrow = useNarrowWindow();
  const [narrowOpen, setNarrowOpen] = useState(false);
  useEffect(() => setNarrowOpen(false), [narrow]);
  const collapsed = narrow ? !narrowOpen : savedCollapsed;
  const toggle = () => (narrow ? setNarrowOpen((o) => !o) : saveCollapsed(!collapsed));
  return { collapsed, toggle };
}
