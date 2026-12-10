import type { ComponentChildren } from 'preact';
import { Field, Input } from '@uma/ui';

/** 정수 입력(빈칸 허용 여부 선택). 화면 공용 */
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
  const { label, value, onChange, help, allowEmpty, min = 0, max = 99_999_999, testId } = props;
  return (
    <Field label={label} help={help}>
      {(id) => (
        <Input
          id={id}
          data-testid={testId}
          inputMode="numeric"
          value={value === null ? '' : String(value)}
          onChange={(raw) => {
            const t = raw.replace(/[,\s]/g, '');
            if (t === '') return onChange(allowEmpty ? null : 0);
            const v = Number(t);
            if (Number.isInteger(v)) onChange(Math.min(max, Math.max(min, v)));
          }}
        />
      )}
    </Field>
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
