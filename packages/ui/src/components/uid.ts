import { useState } from 'preact/hooks';

let seq = 0;

/**
 * 마운트마다 고유한 id. 공용 컴포넌트의 id는 모두 이것으로 만든다. Preact `useId`는 형제 트리에서 같은 id를
 * 다시 내줄 때가 있다(라벨이 다른 칸에 붙거나, 확인 대화상자가 옆 드로어의 제목으로 읽힘).
 */
export function useUniqueId(prefix = 'uma'): string {
  const [id] = useState(() => `${prefix}-${(++seq).toString(36)}`);
  return id;
}
