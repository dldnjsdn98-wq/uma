import type { IconName } from '@uma/schema';
import type { ComponentChildren } from 'preact';
import { Icon } from './Icon.tsx';

export interface LinkRowProps {
  /** 이동할 주소(`#/goal` 같은 해시 주소) */
  href: string;
  /** 한 줄 내용 */
  children: ComponentChildren;
  icon?: IconName;
  /** 오른쪽 보조 정보(날짜·개수·배지) */
  meta?: ComponentChildren;
}

/**
 * 누르면 다른 화면으로 가는 레일선 행(홈의 할 일·일정 목록 등). 행 사이는 1px 레일선,
 * 끝에 › 를 둔다. 여러 개를 `<LinkList>`로 묶는다.
 */
export function LinkRow({ href, children, icon, meta }: LinkRowProps) {
  return (
    <li>
      <a class="uma-link-row" href={href}>
        {icon && <Icon name={icon} />}
        <span class="uma-link-row__text">{children}</span>
        {meta !== undefined && <span class="uma-link-row__meta">{meta}</span>}
        <Icon name="chevron-right" class="uma-link-row__go" />
      </a>
    </li>
  );
}

/** LinkRow 목록(ul). label은 스크린리더용 목록 이름 */
export function LinkList({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <ul class="uma-link-list" aria-label={label}>
      {children}
    </ul>
  );
}
