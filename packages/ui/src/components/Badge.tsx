import type { ComponentChildren } from 'preact';

export interface BadgeProps {
  tone?: 'neutral' | 'primary' | 'success' | 'warning' | 'danger';
  children: ComponentChildren;
  title?: string;
}

export function Badge({ tone = 'neutral', children, title }: BadgeProps) {
  return (
    <span class={`uma-badge${tone === 'neutral' ? '' : ` uma-badge--${tone}`}`} title={title}>
      {children}
    </span>
  );
}

export function Card({ children, class: cls }: { children: ComponentChildren; class?: string }) {
  return <div class={`uma-card${cls ? ` ${cls}` : ''}`}>{children}</div>;
}
