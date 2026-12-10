import type { ComponentChildren } from 'preact';
import { HelpIcon } from './Tooltip.tsx';

export interface StatProps {
  label: string;
  /** 핵심 숫자(800 굵기로 크게) */
  value: ComponentChildren;
  /** 작은 단위: 'Pt', '개', '%' */
  unit?: string;
  /** 보조 한 줄 */
  hint?: ComponentChildren;
  /** ⓘ 도움말 */
  help?: string;
  /** 황동 강조(가장 중요한 숫자 하나에만) */
  accent?: boolean;
}

/** 숫자 요약. 통계는 화면 위에 Stat 한 줄로(docs/05 8장). */
export function Stat({ label, value, unit, hint, help, accent }: StatProps) {
  return (
    <div class={`uma-stat${accent ? ' uma-stat--accent' : ''}`}>
      <span class="uma-stat__label">
        {label}
        {help && <HelpIcon label={`${label} 도움말`}>{help}</HelpIcon>}
      </span>
      <span class="uma-stat__value">
        {value}
        {unit && <span class="uma-stat__unit">{unit}</span>}
      </span>
      {hint && <span class="uma-stat__hint">{hint}</span>}
    </div>
  );
}

export function StatRow({ children }: { children: ComponentChildren }) {
  return <div class="uma-stat-row">{children}</div>;
}
