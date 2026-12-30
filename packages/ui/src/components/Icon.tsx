import type { IconName } from '@uma/schema';
import type { JSX } from 'preact';
import { ICON_SET } from './icon-set.ts';

export interface IconProps {
  name: IconName;
  /** 스크린리더용 이름. 없으면 장식으로 취급(aria-hidden). */
  label?: string;
  /** 크기(px). 기본은 글자 크기에 맞춤(1.25em) */
  size?: number;
  class?: string;
  style?: JSX.CSSProperties;
}

export function Icon({ name, label, size, class: cls, style }: IconProps) {
  const C = ICON_SET[name];
  return (
    <C
      class={`uma-icon${cls ? ` ${cls}` : ''}`}
      {...(size !== undefined ? { size } : {})}
      // 굵기는 icon-stroke 토큰(icon.css). 크기를 정한 아이콘은 크기와 상관없이 같은 굵기로 보이게 24px 기준으로 맞춘다
      style={size !== undefined ? { '--uma-icon-scale': 24 / size, ...style } : style}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    />
  );
}
