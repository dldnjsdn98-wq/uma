import type { IconName } from '@uma/schema';
import type { ComponentChildren } from 'preact';
import { Icon } from './Icon.tsx';

export interface EmptyStateProps {
  icon?: IconName;
  /** 짧은 한 줄: "아직 등록한 개체가 없습니다" */
  title: string;
  /** 선택: 다음 행동 한 줄 */
  description?: ComponentChildren;
  /** 다음 행동 버튼 */
  action?: ComponentChildren;
}

/** 빈 화면 안내. 긴 설명 대신 한 줄 + 행동 버튼을 쓴다. */
export function EmptyState({ icon = 'info', title, description, action }: EmptyStateProps) {
  return (
    <div class="uma-empty">
      <div class="uma-empty__icon">
        <Icon name={icon} />
      </div>
      <p class="uma-empty__title">{title}</p>
      {description && <p class="uma-empty__desc">{description}</p>}
      {action && <div class="uma-empty__action">{action}</div>}
    </div>
  );
}
