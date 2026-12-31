import type { IconName } from '@uma/schema';
import type { ComponentChildren } from 'preact';
import { Icon } from './Icon.tsx';

export type FactorColor = 'blue' | 'red' | 'green' | 'white';

export interface ChipProps {
  children: ComponentChildren;
  /** 필터·선택 칩: 눌림 상태(aria-pressed). 없으면 표시용 칩 */
  selected?: boolean;
  onClick?: () => void;
  icon?: IconName;
  /** 오른쪽 개수 */
  count?: number;
  /** 인자 색(청 스탯·적 적성·녹 고유·흰 스킬) — 정보 색으로만 쓴다 */
  factor?: FactorColor;
  title?: string;
  /** 누르는 칩의 이름. 글자만으로 동작을 알 수 없을 때 보이는 글자를 넣어 쓴다(× 칩: '단거리 빼기') */
  'aria-label'?: string;
}

/** 필터·선택 칩, 또는 인자·스킬 표시 칩. */
export function Chip({
  children,
  selected,
  onClick,
  icon,
  count,
  factor,
  title,
  'aria-label': ariaLabel,
}: ChipProps) {
  const interactive = onClick !== undefined;
  const cls = [
    'uma-chip',
    !interactive && 'uma-chip--static',
    factor && `uma-chip--factor uma-chip--${factor}`,
  ]
    .filter(Boolean)
    .join(' ');
  const inner = (
    <>
      {icon && <Icon name={icon} />}
      {children}
      {count !== undefined && <span class="uma-chip__count">{count}</span>}
    </>
  );
  return interactive ? (
    <button
      type="button"
      class={cls}
      aria-label={ariaLabel}
      aria-pressed={selected ?? undefined}
      onClick={onClick}
      title={title}
    >
      {inner}
    </button>
  ) : (
    <span class={cls} title={title}>
      {inner}
    </span>
  );
}

export function ChipGroup({ children, label }: { children: ComponentChildren; label?: string }) {
  return (
    <div class="uma-chip-group" role="group" aria-label={label}>
      {children}
    </div>
  );
}
