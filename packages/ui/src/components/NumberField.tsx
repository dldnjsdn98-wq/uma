import type { JSX } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { Field } from './Form.tsx';

type InputAttrs = Omit<
  JSX.InputHTMLAttributes<HTMLInputElement>,
  'type' | 'label' | 'value' | 'min' | 'max' | 'step' | 'onChange' | 'onInput' | 'onBlur' | 'ref'
>;

interface BaseProps extends InputAttrs {
  label: string;
  /** ⓘ 도움말 */
  help?: string;
  error?: string;
  /** 범위. 치는 동안에는 자르지 않고, 칸을 떠나거나 Enter를 누를 때 맞춘다 */
  min?: number;
  max?: number;
  /** 화살표로 바뀌는 크기. 정수(기본 1)면 값도 정수로 반올림하고, 소수면 소수를 그대로 받는다 */
  step?: number;
}

interface RequiredProps extends BaseProps {
  allowEmpty?: false;
  value: number;
  onChange: (value: number) => void;
}

interface OptionalProps extends BaseProps {
  /** 빈칸을 값 없음(null)으로 받는다. 기본은 받지 않고, 비운 채 떠나면 원래 값으로 돌아간다 */
  allowEmpty: true;
  value: number | null;
  onChange: (value: number | null) => void;
}

export type NumberFieldProps = RequiredProps | OptionalProps;

/** 범위와 자릿수에 맞춘 값(순수) */
export function fitNumber(n: number, min: number, max: number, integer: boolean): number {
  return Math.min(max, Math.max(min, integer ? Math.round(n) : n));
}

/**
 * 숫자 입력 칸(라벨 포함).
 *
 * 치는 동안에는 글자를 건드리지 않는다. "1800"을 치는 중간의 "1"을 최솟값 100으로 바꾸면 "100800"이
 * 되기 때문이다. 이미 범위에 맞는 값이면 바로 `onChange`로 알려 결과가 함께 바뀌고, 맞지 않으면
 * 칸을 떠나거나 Enter를 누를 때 맞춰서 알린다.
 */
export function NumberField(props: NumberFieldProps) {
  const {
    label,
    help,
    error,
    value,
    onChange,
    allowEmpty,
    min = -Infinity,
    max = Infinity,
    step = 1,
    class: cls,
    onKeyDown,
    ...rest
  } = props;
  const integer = Number.isInteger(step);
  /** 고치는 중인 글자. null이면 value를 그대로 보인다 */
  const [draft, setDraft] = useState<string | null>(null);
  /** 고치기 시작한 뒤 마지막으로 알린 값(아직 없으면 undefined) */
  const reported = useRef<number | null | undefined>(undefined);

  const report = (next: number | null) => {
    if (next === (reported.current === undefined ? value : reported.current)) return;
    reported.current = next;
    (onChange as (v: number | null) => void)(next);
  };

  const edit = (input: HTMLInputElement) => {
    setDraft(input.value);
    if (input.value === '') {
      // "-"처럼 아직 숫자가 아닌 글자도 빈 문자열로 온다(badInput). 지운 것과 가른다
      if (allowEmpty && !input.validity.badInput) report(null);
      return;
    }
    const n = Number(input.value);
    if (n === fitNumber(n, min, max, integer)) report(n);
  };

  const finish = (input: HTMLInputElement) => {
    if (draft === null) return;
    if (draft !== '') report(fitNumber(Number(draft), min, max, integer));
    // 숫자가 아닌 글자는 value가 빈 문자열이라 다시 그려도 화면에 남을 수 있어 직접 지운다
    else if (input.validity.badInput) input.value = '';
    setDraft(null);
    reported.current = undefined;
  };

  return (
    <Field label={label} help={help} error={error}>
      {(id) => (
        <input
          inputMode={integer && min >= 0 ? 'numeric' : 'decimal'}
          {...rest}
          id={id}
          class={`uma-input${cls ? ` ${cls}` : ''}`}
          type="number"
          min={Number.isFinite(min) ? min : undefined}
          max={Number.isFinite(max) ? max : undefined}
          step={step}
          value={draft ?? (value === null ? '' : String(value))}
          onInput={(e) => edit(e.currentTarget)}
          onBlur={(e) => finish(e.currentTarget)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') finish(e.currentTarget);
            onKeyDown?.(e);
          }}
        />
      )}
    </Field>
  );
}
