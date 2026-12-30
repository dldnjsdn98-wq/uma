import type { ComponentChildren } from 'preact';

export interface PageHeaderProps {
  title: string;
  /**
   * - `'name'`(기본): 목록·설정 화면의 이름(`보유`)
   * - `'sentence'`: 할 일이 하나인 화면의 문장(`본육성 덱을 짤 차례예요`). 어절에서 끊고 두 줄로 고르게 나눈다.
   *   끊을 자리를 정하려면 title에 줄바꿈(`\n`)을 넣는다. 동작은 제목 아래로 간다
   */
  kind?: 'name' | 'sentence';
  /** 문장 제목의 크기. `'sm'`(22, 아래 여백 없음)은 버블 창. 기본 `'md'`(25) */
  size?: 'md' | 'sm';
  /** 문장 제목 바로 아래 한 줄: 까닭이나 조건(`교토 잔디 2000m, 선행`). 설명 문단을 넣지 않는다 */
  note?: ComponentChildren;
  /** 주요 동작 1~2개(docs/05 4장). 부제·설명 문단은 두지 않는다 */
  actions?: ComponentChildren;
  /** 제목 옆 작은 요소(배지·ⓘ) */
  extra?: ComponentChildren;
}

/** 화면 머리: 제목 + 주요 동작. */
export function PageHeader({
  title,
  kind = 'name',
  size = 'md',
  note,
  actions,
  extra,
}: PageHeaderProps) {
  const sentence = kind === 'sentence';
  const last = title.search(/\S+\s*$/);
  const cls = [
    'uma-page-header',
    sentence && 'uma-page-header--sentence',
    sentence && size === 'sm' && 'uma-page-header--sm',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div class={cls}>
      <h1 class="uma-page-header__title">
        {extra ? (
          <>
            {title.slice(0, last)}
            {/* 마지막 낱말과 함께 줄을 바꾼다: ⓘ나 배지가 다음 줄에 혼자 남지 않게 */}
            <span class="uma-page-header__last">
              {title.slice(last)}
              <span class="uma-page-header__extra">{extra}</span>
            </span>
          </>
        ) : (
          title
        )}
      </h1>
      {note && <p class="uma-page-header__note">{note}</p>}
      {actions && <div class="uma-page-header__actions">{actions}</div>}
    </div>
  );
}
