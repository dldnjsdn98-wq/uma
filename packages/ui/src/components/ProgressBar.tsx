import type { ComponentChildren } from 'preact';

export interface ProgressBarProps {
  /** 0~max. 없으면 진행률을 모르는 상태(움직이는 막대) */
  value?: number;
  max?: number;
  label?: ComponentChildren;
  /** 오른쪽에 보일 값 문구. 기본 백분율 */
  valueText?: string;
}

export function ProgressBar({ value, max = 100, label, valueText }: ProgressBarProps) {
  const indeterminate = value === undefined;
  const pct = indeterminate ? 0 : Math.round((Math.min(max, Math.max(0, value)) / max) * 100);
  const text = valueText ?? (indeterminate ? undefined : `${pct}%`);
  return (
    <div class={`uma-progress${indeterminate ? ' uma-progress--indeterminate' : ''}`}>
      {(label || text) && (
        <div class="uma-progress__label">
          <span>{label}</span>
          {text && <span>{text}</span>}
        </div>
      )}
      <div
        class="uma-progress__track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={indeterminate ? undefined : value}
        aria-valuetext={text}
        aria-label={typeof label === 'string' ? label : undefined}
      >
        <div class="uma-progress__bar" style={indeterminate ? undefined : { width: `${pct}%` }} />
      </div>
    </div>
  );
}
