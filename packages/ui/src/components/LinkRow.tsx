import type { IconName } from '@uma/schema';
import type { ComponentChildren } from 'preact';
import { Icon } from './Icon.tsx';

interface RowContentProps {
  /** 한 줄 내용(이름) */
  children: ComponentChildren;
  icon?: IconName;
  /** 이름 아래 둘째 줄: 짧은 설명이나 상태(`진행 중`, `가진 카드로만 추천해 드려요`) */
  description?: ComponentChildren;
  /** 오른쪽 값(날짜·개수·배지) */
  meta?: ComponentChildren;
  /** 값을 강조색으로(오늘 끝나는 일정처럼 지금 봐야 하는 것 하나) */
  metaTone?: 'accent';
}

export interface LinkRowProps extends RowContentProps {
  /** 이동할 주소(`#/goal` 같은 해시 주소) */
  href: string;
}

export interface ActionRowProps extends RowContentProps {
  onClick: () => void;
  /** 이 행이 연 것이 옆에 떠 있다(고른 행을 강조한다) */
  selected?: boolean;
}

/** 행의 안쪽(아이콘, 이름과 설명, 값). `Collapsible look="row"`도 쓴다(패키지 안에서만) */
export function RowContent({ children, icon, description, meta, metaTone }: RowContentProps) {
  return (
    <>
      {icon && <Icon name={icon} />}
      {description === undefined ? (
        <span class="uma-row__main">{children}</span>
      ) : (
        <span class="uma-row__main uma-row__main--wrap">
          {children} <span class="uma-row__desc">{description}</span>
        </span>
      )}
      {/* 공백: 스크린리더가 이름과 값을 붙여 읽지 않게(화면에는 자리를 차지하지 않는다) */}
      {meta !== undefined && ' '}
      {meta !== undefined && (
        <span class={`uma-row__meta${metaTone ? ` uma-row__meta--${metaTone}` : ''}`}>{meta}</span>
      )}
    </>
  );
}

/**
 * 누르면 다른 화면으로 가는 레일선 행(홈의 할 일·일정 목록 등). 행 사이는 1px 레일선,
 * 끝에 › 를 둔다. 여러 개를 `<LinkList>`로 묶는다. 보기 전용 행은 같은 CSS 클래스
 * (`uma-rows`·`uma-row`)를 직접 쓴다.
 */
export function LinkRow({ href, ...content }: LinkRowProps) {
  return (
    <li>
      <a class="uma-row uma-row--action" href={href}>
        <RowContent {...content} />
        <Icon name="chevron-right" class="uma-row__go" />
      </a>
    </li>
  );
}

/**
 * 누르면 창을 열거나 다음 단계로 가는 행. 모양은 `LinkRow`와 같고 `<LinkList>` 안에 함께 둔다.
 * 그 자리에서 펼치는 행은 `<Collapsible look="row">`를 쓴다
 */
export function ActionRow({ onClick, selected, ...content }: ActionRowProps) {
  return (
    <li>
      <button
        type="button"
        class="uma-row uma-row--action"
        aria-pressed={selected}
        onClick={onClick}
      >
        <RowContent {...content} />
        <Icon name="chevron-right" class="uma-row__go" />
      </button>
    </li>
  );
}

/**
 * LinkRow·ActionRow 목록(ul). label은 스크린리더용 목록 이름.
 * `plain`: 선 없이 여백으로만 나누고 이름을 16으로 키운다(행이 셋 이하이거나 덩어리로 나뉜 화면, docs/05 5.3)
 */
export function LinkList({
  label,
  plain,
  children,
}: {
  label: string;
  plain?: boolean;
  children: ComponentChildren;
}) {
  return (
    <ul class={`uma-rows${plain ? ' uma-rows--plain' : ''}`} aria-label={label}>
      {children}
    </ul>
  );
}
