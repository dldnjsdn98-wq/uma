import type { ComponentChildren } from 'preact';

export interface PageHeaderProps {
  title: string;
  /**
   * - `'name'`(기본): 목록·설정 화면의 이름(`보유`). 한 줄이고 동작이 옆에 온다
   * - `'sentence'`: 할 일이 하나인 화면의 문장(`하던 육성을 이어서 할 수 있어요`). 두 줄까지, 어절에서 고르게
   *   끊고, 동작은 아래에 둔다. 원하는 자리에서 끊으려면 title에 줄바꿈(`\n`)을 넣는다
   */
  kind?: 'name' | 'sentence';
  /** 버블 창처럼 좁은 유리 창 안이면 `'glass'`(글자 24). 기본 `'page'`(26) */
  size?: 'page' | 'glass';
  /** 주요 동작 1~2개(docs/05 4장). 부제·설명 문단은 두지 않는다. 유리 창에서는 닫기 단추 */
  actions?: ComponentChildren;
  /** 제목 옆 작은 요소(배지·ⓘ) */
  extra?: ComponentChildren;
}

/** 화면 머리: 제목 + 주요 동작. */
export function PageHeader({
  title,
  kind = 'name',
  size = 'page',
  actions,
  extra,
}: PageHeaderProps) {
  const cls = [
    'uma-page-header',
    kind === 'sentence' && 'uma-page-header--sentence',
    size === 'glass' && 'uma-page-header--glass',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div class={cls}>
      <h1 class="uma-page-header__title">
        {title}
        {extra && <span style={{ marginLeft: '8px', verticalAlign: 'middle' }}>{extra}</span>}
      </h1>
      {actions && <div class="uma-page-header__actions">{actions}</div>}
    </div>
  );
}
