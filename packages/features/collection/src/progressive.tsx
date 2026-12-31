/**
 * 긴 격자를 조금씩 그린다(#22): 처음 CHUNK장만 그리고, 끝에 가까워지면 더 그린다.
 * 목록이 바뀌면(필터·검색) 처음부터 다시. IntersectionObserver가 없는 환경(테스트)은 모두 그린다.
 */
import type { Ref } from 'preact';
import { useEffect, useState } from 'preact/hooks';

const CHUNK = 48;

export interface ProgressiveList<T> {
  visible: readonly T[];
  /** 아직 그리지 않은 항목이 있는지 */
  more: boolean;
  sentinel: Ref<HTMLDivElement>;
}

export function useProgressive<T>(items: readonly T[], resetKey: string): ProgressiveList<T> {
  const [count, setCount] = useState(CHUNK);
  // 끝 표시는 보기를 바꾸면 새로 생길 수 있어 요소 자체를 상태로 둔다(붙을 때마다 다시 관찰)
  const [end, setEnd] = useState<HTMLDivElement | null>(null);
  useEffect(() => setCount(CHUNK), [resetKey]);
  useEffect(() => {
    if (!end || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) setCount((c) => c + CHUNK);
      },
      { rootMargin: '600px 0px' },
    );
    io.observe(end);
    return () => io.disconnect();
    // 관찰자는 범위에 드나들 때만 알린다. 더 그린 뒤에도 끝이 범위 안일 수 있어 묶음마다 새로 관찰한다
  }, [end, count]);
  const all = typeof IntersectionObserver === 'undefined';
  const visible = all ? items : items.slice(0, count);
  return { visible, more: visible.length < items.length, sentinel: setEnd };
}

/** 격자 끝에 두는 표시. 화면에 가까워지면 다음 묶음을 그린다. */
export function Sentinel({ list }: { list: ProgressiveList<unknown> }) {
  return list.more ? (
    <div ref={list.sentinel} class="collection-sentinel" aria-hidden="true" />
  ) : null;
}
