import type { ComponentChildren } from 'preact';
import { useUniqueId } from './uid.ts';

export interface ProgressBarProps {
  /** 0~max. 없으면 진행률을 모르는 상태(움직이는 막대) */
  value?: number;
  max?: number;
  label?: ComponentChildren;
  /** 오른쪽에 보일 값 문구. 기본 백분율 */
  valueText?: string;
  /** 막대 색: 기본 primary, 상태는 ok·warn·danger */
  tone?: 'primary' | 'ok' | 'warn' | 'danger';
  /** 기준선(0~max 위치에 세로 눈금과 이름) */
  markers?: readonly { value: number; label: string }[];
}

export function ProgressBar({
  value,
  max = 100,
  label,
  valueText,
  tone = 'primary',
  markers,
}: ProgressBarProps) {
  const id = useUniqueId();
  const indeterminate = value === undefined;
  const at = (v: number) => (Math.min(max, Math.max(0, v)) / max) * 100;
  const pct = indeterminate ? 0 : Math.round(at(value));
  const text = valueText ?? (indeterminate ? undefined : `${pct}%`);
  const cls = [
    'uma-progress',
    indeterminate && 'uma-progress--indeterminate',
    tone !== 'primary' && `uma-progress--${tone}`,
    markers?.length && 'uma-progress--marked',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div class={cls}>
      {(label || text) && (
        <div class="uma-progress__label">
          <span id={id}>{label}</span>
          {text && <span>{text}</span>}
        </div>
      )}
      <div class="uma-progress__rail">
        <div
          class="uma-progress__track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={max}
          aria-valuenow={indeterminate ? undefined : value}
          aria-valuetext={text}
          aria-labelledby={label ? id : undefined}
        >
          <div class="uma-progress__bar" style={indeterminate ? undefined : { width: `${pct}%` }} />
        </div>
        {markers?.map((mk) => (
          <span
            key={mk.label}
            class="uma-progress__marker"
            style={{ left: `${at(mk.value)}%` }}
            aria-hidden="true"
          />
        ))}
      </div>
      {/* 이름은 한 줄에 하나씩: 기준선이 가까워도 겹치지 않는다. 자리만큼 왼쪽으로 당겨 막대 밖으로 나가지 않게 한다 */}
      {markers?.map((mk) => (
        <span
          key={mk.label}
          class="uma-progress__marker-label"
          style={{ marginLeft: `${at(mk.value)}%`, transform: `translateX(-${at(mk.value)}%)` }}
          aria-hidden="true"
        >
          {mk.label}
        </span>
      ))}
    </div>
  );
}
