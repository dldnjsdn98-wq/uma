import { useState } from 'preact/hooks';

let seq = 0;

/**
 * 마운트마다 고유한 id. Preact `useId`는 조건부로 바뀌는 형제 트리에서 같은 id를 다시 내줄 때가 있어
 * (라벨이 다른 컨트롤에 붙음) label-for 연결에는 이것을 쓴다.
 */
export function useUniqueId(prefix = 'uma'): string {
  const [id] = useState(() => `${prefix}-${(++seq).toString(36)}`);
  return id;
}
