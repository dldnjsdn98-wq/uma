import type { ComponentChildren } from 'preact';
import { HelpIcon } from '@uma/ui';

/** 설정 한 줄: 왼쪽 이름(도움말), 오른쪽 조작이나 값 */
export function Row({
  label,
  help,
  as: Tag = 'div',
  children,
}: {
  label: ComponentChildren;
  /** 도움말(문자열 label일 때만) */
  help?: string;
  /** 목록 안에 둘 때 'li' */
  as?: 'div' | 'li';
  children: ComponentChildren;
}) {
  return (
    <Tag class="uma-shell-settings__row">
      <span class="uma-shell-settings__label">
        {label}
        {help && <HelpIcon label={`${String(label)} 도움말`}>{help}</HelpIcon>}
      </span>
      {children}
    </Tag>
  );
}
