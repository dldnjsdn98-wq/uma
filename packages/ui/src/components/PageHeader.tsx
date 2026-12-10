import type { ComponentChildren } from 'preact';

export interface PageHeaderProps {
  title: string;
  /** 주요 동작 1~2개(docs/05 4장). 부제·설명 문단은 두지 않는다 */
  actions?: ComponentChildren;
  /** 제목 옆 작은 요소(배지·ⓘ) */
  extra?: ComponentChildren;
}

/** 화면 머리: 제목 한 줄 + 주요 동작. */
export function PageHeader({ title, actions, extra }: PageHeaderProps) {
  return (
    <div class="uma-page-header">
      <h1 class="uma-page-header__title">
        {title}
        {extra && <span style={{ marginLeft: '8px', verticalAlign: 'middle' }}>{extra}</span>}
      </h1>
      {actions && <div class="uma-page-header__actions">{actions}</div>}
    </div>
  );
}
