import type { IconName } from '@uma/schema';
import type { ComponentChildren } from 'preact';
import { Icon } from './Icon.tsx';

export interface EmptyStateProps {
  icon?: IconName;
  /** 한 줄: "보유한 말이 없어요" */
  title: string;
  /** 동작 버튼 하나: [가져오기] */
  action?: ComponentChildren;
}

/** 빈 상태 = 한 줄 + 동작 버튼(docs/05 6장). 설명 문단은 두지 않는다. */
export function EmptyState({ icon = 'info', title, action }: EmptyStateProps) {
  return (
    <div class="uma-empty">
      <Icon name={icon} />
      <p class="uma-empty__title">{title}</p>
      {action}
    </div>
  );
}
