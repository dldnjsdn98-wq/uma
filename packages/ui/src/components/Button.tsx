import type { IconName } from '@uma/schema';
import type { ComponentChildren, JSX } from 'preact';
import { Icon } from './Icon.tsx';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps extends Omit<JSX.HTMLAttributes<HTMLButtonElement>, 'icon' | 'size'> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  icon?: IconName;
  /** 아이콘 뒤에 붙는 아이콘 */
  iconEnd?: IconName;
  loading?: boolean;
  block?: boolean;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  children?: ComponentChildren;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  iconEnd,
  loading,
  block,
  disabled,
  type = 'button',
  class: cls,
  children,
  ...rest
}: ButtonProps) {
  const classes = [
    'uma-btn',
    `uma-btn--${variant}`,
    size === 'sm' && 'uma-btn--sm',
    block && 'uma-btn--block',
    cls,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type={type}
      class={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? (
        <span class="uma-btn__spinner" aria-hidden="true" />
      ) : (
        icon && <Icon name={icon} />
      )}
      {children}
      {iconEnd && <Icon name={iconEnd} />}
    </button>
  );
}

export interface IconButtonProps extends Omit<ButtonProps, 'icon' | 'iconEnd' | 'children'> {
  icon: IconName;
  /** 필수: 스크린리더·툴팁에 쓰는 이름 */
  label: string;
}

/** 아이콘만 있는 버튼. label이 aria-label과 title이 된다. */
export function IconButton({
  icon,
  label,
  variant = 'ghost',
  class: cls,
  ...rest
}: IconButtonProps) {
  return (
    <Button
      variant={variant}
      class={`uma-btn--icon${cls ? ` ${cls}` : ''}`}
      aria-label={label}
      title={label}
      {...rest}
    >
      <Icon name={icon} />
    </Button>
  );
}
