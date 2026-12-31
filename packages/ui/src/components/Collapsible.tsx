import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { Icon } from './Icon.tsx';
import { RowContent } from './LinkRow.tsx';
import { useUniqueId } from './uid.ts';

export interface CollapsibleProps {
  /** 보통 '고급' */
  title: string;
  children: ComponentChildren;
  defaultOpen?: boolean;
  /** 제어형으로 쓸 때 */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** `'row'`: `LinkRow`와 같은 모양의 행(이름 16, 오른쪽 값과 화살표). 기본은 작고 흐린 제목(고급 설정) */
  look?: 'row';
  /** 행 오른쪽의 값(`2개`). `look="row"`에서만 보인다 */
  value?: ComponentChildren;
  /** 행 아래 선을 없앤다(여백으로 나눌 때, `LinkList plain`과 같다) */
  plain?: boolean;
}

/** 접이식 영역: 고급 설정(가중치·탐색 시간 등)은 여기에 넣고 기본은 닫는다(docs/05 2장). */
export function Collapsible({
  title,
  children,
  defaultOpen = false,
  open,
  onOpenChange,
  look,
  value,
  plain,
}: CollapsibleProps) {
  const id = useUniqueId();
  const [inner, setInner] = useState(defaultOpen);
  const isOpen = open ?? inner;
  const toggle = () => {
    setInner(!isOpen);
    onOpenChange?.(!isOpen);
  };
  const row = look === 'row';
  // 행의 모양은 rows.css 하나에서 나온다. 다른 화면으로 가는 행과 달라지지 않게 같은 클래스를 쓴다
  const cls = row
    ? `uma-rows--plain uma-collapsible--row${plain ? '' : ' uma-collapsible--line'}`
    : 'uma-collapsible';
  return (
    <div class={cls}>
      <button
        type="button"
        class={row ? 'uma-row uma-row--action' : 'uma-collapsible__trigger'}
        aria-expanded={isOpen}
        aria-controls={`${id}-body`}
        onClick={toggle}
      >
        {row ? (
          <RowContent meta={value}>{title}</RowContent>
        ) : (
          <span style={{ flex: 1 }}>{title}</span>
        )}
        <Icon name="chevron-down" class={row ? 'uma-row__go' : undefined} />
      </button>
      <div id={`${id}-body`} class="uma-collapsible__body" hidden={!isOpen}>
        {isOpen && children}
      </div>
    </div>
  );
}
