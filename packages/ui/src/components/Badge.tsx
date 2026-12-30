import type { IconName } from '@uma/schema';
import type { ComponentChildren, JSX } from 'preact';
import { Icon } from './Icon.tsx';

export type BadgeTone = 'neutral' | 'accent' | 'ok' | 'warn' | 'danger';

export interface BadgeProps {
  /** neutral: 레일 테두리, accent: 강조, ok·warn·danger: 상태(아이콘을 같이 쓴다) */
  tone?: BadgeTone;
  icon?: IconName;
  children: ComponentChildren;
  title?: string;
}

/** 짧은 상태 표시: `예상`, `확인 필요`, `종료`, `돌파 미입력`(docs/05 6장). */
export function Badge({ tone = 'neutral', icon, children, title }: BadgeProps) {
  return (
    <span class={`uma-badge${tone === 'neutral' ? '' : ` uma-badge--${tone}`}`} title={title}>
      {icon && <Icon name={icon} />}
      {children}
    </span>
  );
}

export interface PanelProps {
  children: ComponentChildren;
  /**
   * - `'flat'`(기본): 본문 패널. 그림자가 없다
   * - `'glass'`: 게임이나 본문 위에 떠 있는 창(버블 창, 한 줄 추천). 유리 안에 유리를 넣지 않는다
   */
  material?: 'flat' | 'glass';
  /** 안쪽 여백(`panel-pad`). 표·목록을 넣을 때는 끈다 */
  padded?: boolean;
  class?: string;
  style?: JSX.CSSProperties;
}

/** 면(Surface) 영역. 패널 안에 패널을 넣지 않는다. 목록을 카드로 쪼개지 않고 이 안에 레일선 행으로 둔다. */
export function Panel({
  children,
  material = 'flat',
  padded = true,
  class: cls,
  style,
}: PanelProps) {
  const classes = [
    'uma-panel',
    material === 'glass' && 'uma-panel--glass uma-glass',
    padded && 'uma-panel--pad',
    cls,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div class={classes} style={style}>
      {children}
    </div>
  );
}

/** 키보드 단축키 표시: <Kbd>Ctrl</Kbd><Kbd>K</Kbd> */
export function Kbd({ children }: { children: ComponentChildren }) {
  return <kbd class="uma-kbd">{children}</kbd>;
}
