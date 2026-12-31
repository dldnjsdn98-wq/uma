import type { ComponentChildren } from 'preact';
import { RESOURCE_KEYS } from '@uma/domain/income';
import type { Resources } from '@uma/schema/data';
import { Field, Input, NumberField as SharedNumberField } from '@uma/ui';
import { m } from './messages.ts';

/**
 * 미래시 숫자 칸: 공용 칸(@uma/ui)에 0 이상 정수, 재화 최댓값, 비우면 0이라는 규칙만 더한다.
 * `allowEmpty`면 빈칸이 null이다.
 */
export function NumberField(props: {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  help?: string;
  allowEmpty?: boolean;
  min?: number;
  max?: number;
  testId?: string;
}) {
  const { onChange, allowEmpty, min = 0, max = 99_999_999, testId, ...rest } = props;
  return (
    <SharedNumberField
      {...rest}
      allowEmpty
      min={min}
      max={max}
      data-testid={testId}
      onChange={(v) => onChange(allowEmpty ? v : (v ?? 0))}
    />
  );
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function DateField(props: {
  label: string;
  value: string | null;
  onChange: (v: string | null) => void;
  help?: string;
  testId?: string;
}) {
  return (
    <Field label={props.label} help={props.help}>
      {(id) => (
        <Input
          id={id}
          type="date"
          data-testid={props.testId}
          value={props.value ?? ''}
          onChange={(v) => props.onChange(DATE_RE.test(v) ? v : null)}
        />
      )}
    </Field>
  );
}

/** 입력 묶음(격자 배치) */
export function FieldGrid({ children }: { children: ComponentChildren }) {
  return <div class="future-fields">{children}</div>;
}

/** 재화 4종 입력(빈칸은 0) */
export function ResourceFields(props: { value: Resources; onChange: (v: Resources) => void }) {
  return (
    <FieldGrid>
      {RESOURCE_KEYS.map((k) => (
        <NumberField
          key={k}
          label={m.res[k]}
          value={props.value[k]}
          onChange={(v) => props.onChange({ ...props.value, [k]: v ?? 0 })}
        />
      ))}
    </FieldGrid>
  );
}

/** 뽑는 풀 선택지 */
export const POOL_ITEMS = [
  { value: 'chara', label: m.plan.poolChara },
  { value: 'support', label: m.plan.poolSupport },
] as const;
export const POOL_ITEMS_WITH_BOTH = [
  ...POOL_ITEMS,
  { value: 'both', label: m.plan.poolBoth },
] as const;
