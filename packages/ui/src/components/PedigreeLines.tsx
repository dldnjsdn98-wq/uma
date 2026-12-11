import type { ComponentChildren } from 'preact';
import type { ColorToken } from '../tokens/index.ts';

export interface PedigreeNode {
  id: string;
  /** 칸 내용. 글자면 기본 이름표, 요소면 그대로(ImageCard 등) */
  content: ComponentChildren;
  /** 부모(가계도는 2, 덱의 "카드 → 스킬"은 여러 개) */
  parents?: readonly PedigreeNode[];
}

export interface PedigreeLinesProps {
  root: PedigreeNode;
  /** 자동 설계 결과가 나올 때 한 번: 선이 그려지는 장면(동작 줄이기 설정을 따름) */
  draw?: boolean;
  /** 스크린리더용 요약 */
  label: string;
  /** 세대 사이 간격(px). 기본 28 */
  gap?: number;
  /** 선 굵기(px). 기본: 토큰 `pedigree-line-width` */
  lineWidth?: number;
  /** 선 색(토큰 이름). 기본: 토큰 `pedigree-line` */
  lineColor?: ColorToken;
}

function Node({ node }: { node: PedigreeNode }) {
  return (
    <div class="uma-pedigree__node">
      <div class="uma-pedigree__self">
        {typeof node.content === 'string' ? (
          <span class="uma-pedigree__label">{node.content}</span>
        ) : (
          node.content
        )}
      </div>
      {node.parents && node.parents.length > 0 && (
        <div class="uma-pedigree__parents">
          {node.parents.map((p) => (
            <div key={p.id} class="uma-pedigree__parent">
              <Node node={p} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * 혈통서 괄호선(대표 요소, docs/05 5.4): 직각 괄호선으로 세대를 잇는다(왼쪽 자식 → 오른쪽 부모).
 * 인자작 덱의 "카드 → 얻는 목표 스킬" 관계도 같은 선으로 잇는다.
 */
export function PedigreeLines({
  root,
  draw,
  label,
  gap,
  lineWidth,
  lineColor,
}: PedigreeLinesProps) {
  const vars: Record<string, string> = {};
  if (gap) vars['--uma-ped-gap'] = `${gap}px`;
  if (lineWidth !== undefined) vars['--uma-ped-width'] = `${lineWidth}px`;
  if (lineColor) vars['--uma-ped-color'] = `var(--uma-${lineColor})`;
  return (
    <div
      class={`uma-pedigree${draw ? ' uma-pedigree--draw' : ''}`}
      role="group"
      aria-label={label}
      style={vars}
    >
      <Node node={root} />
    </div>
  );
}
