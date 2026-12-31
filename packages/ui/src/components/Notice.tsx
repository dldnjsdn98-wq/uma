import type { IconName } from '@uma/schema';
import type { ComponentChildren } from 'preact';
import { Icon } from './Icon.tsx';

export type NoticeTone = 'neutral' | 'ok' | 'warn' | 'danger';

export interface NoticeProps {
  tone?: NoticeTone;
  /** 기본: warn·danger는 warning, ok는 check, neutral은 info */
  icon?: IconName;
  children: ComponentChildren;
}

const ICON: Record<NoticeTone, IconName> = {
  neutral: 'info',
  ok: 'check',
  warn: 'warning',
  danger: 'warning',
};

/**
 * 알림 줄: 문장으로 된 안내·경고 한 줄(줄바꿈 됨). 짧은 상태 낱말은 Badge, 문장은 이것을 쓴다
 * (UI/UX 점검 #18: 배지에 문장을 넣으면 좁은 폭에서 넘친다). 화면에 늘 있는 안내라 알림(role=alert)으로 읽히게 하지 않는다.
 */
export function Notice({ tone = 'neutral', icon, children }: NoticeProps) {
  return (
    <p class={`uma-notice${tone === 'neutral' ? '' : ` uma-notice--${tone}`}`}>
      <Icon name={icon ?? ICON[tone]} />
      <span>{children}</span>
    </p>
  );
}
