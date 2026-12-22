/** 부모·조부모 6칸의 관계와 배치 검사(빔·정밀 탐색이 함께 쓴다) */
import type { TopEntry } from '../lineage/plan.ts';

/** 칸 → 그 칸을 계승원으로 쓰는 육성 / 형제 칸(부모·조부모 6칸) */
export const PARENT_OF = [-1, 0, 0, 1, 1, 2, 2];
export const SIBLING_OF = [-1, -1, 1, -1, 3, -1, 5];

export const popcount = (m: number) => {
  let n = 0;
  while (m) {
    m &= m - 1;
    n++;
  }
  return n;
};

/** 부모·형제 칸과 같은 캐릭터이거나, 같은 실제 개체를 두 칸에 두는 배치인지 */
export function clashes(
  nodes: readonly (TopEntry | null | undefined)[],
  c: TopEntry,
  slot: number,
): boolean {
  const character = c.card.characterId;
  const sibling = SIBLING_OF[slot]!;
  return (
    character === nodes[PARENT_OF[slot]!]?.card.characterId ||
    (sibling > 0 && character === nodes[sibling]?.card.characterId) ||
    (!!c.individual && nodes.some((n) => n?.key === c.key))
  );
}
