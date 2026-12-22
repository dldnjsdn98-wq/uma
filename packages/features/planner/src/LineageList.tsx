import type { ComponentChildren } from 'preact';
import { depthOf, parentsOf } from '@uma/domain/lineage';
import { m } from './messages.ts';

interface Props {
  /** 보여 줄 세대(2 = 조부모까지, 4 = 현조부까지) */
  depth: number;
  /** 위로 더 보여 줄 칸이 없는지(실제 개체) */
  ended: (index: number) => boolean;
  /** 칸 내용 */
  node: (index: number) => ComponentChildren;
}

/** 폰용 세로 목록(PLN-06): 최종 주자, 부모 1 계통, 부모 2 계통. 계통마다 부모 아래에 그 윗세대를 들여 쓴다 */
export function LineageList({ depth, ended, node }: Props) {
  const branch = (i: number): number[] => [
    i,
    ...(depthOf(i) < depth && !ended(i) ? parentsOf(i).flatMap(branch) : []),
  ];
  const branches = ended(0) ? [] : parentsOf(0).map(branch);
  return (
    <div class="pln-lineage" role="group" aria-label={m.tree.label}>
      {[[0], ...branches].map((slots) => (
        <ul key={slots[0]} class="uma-rows" aria-label={m.tree.branch(slots[0]!)}>
          {slots.map((i) => (
            <li
              key={i}
              class="pln-lineage__slot"
              style={{ '--pln-indent': Math.max(0, depthOf(i) - 1) }}
            >
              <div class="uma-row">{node(i)}</div>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}
