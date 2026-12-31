import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Field } from './Form.tsx';
import { numberText } from './number-text.ts';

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
 * 치는 동안에는 앞의 0을 떼는 것("03" → "3") 말고는 글자를 건드리지 않는다. "1800"을 치는 중간의 "1"을 최솟값 100으로 바꾸면 "100800"이
 * 되기 때문이다. 이미 범위에 맞는 값이면 바로 `onChange`로 알려 결과가 함께 바뀌고, 맞지 않으면
 * 칸을 떠나거나 Enter를 누를 때 맞춰서 알린다. 고치는 동안 밖에서 value가 바뀌면 칠 때는 글자를 두고,
 * 떠날 때 바뀐 값을 보인다.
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
  /** 고치는 중에만 있다: 시작할 때 값, 마지막으로 알린 값, 지금 글자 */
  const editing = useRef<{ start: number | null; sent: number | null; text: string } | null>(null);

  const report = (next: number | null) => {
    const e = editing.current;
    if (!e || next === e.sent) return;
    e.sent = next;
    (onChange as (v: number | null) => void)(next);
  };

  const edit = (input: HTMLInputElement, event: Event) => {
    const text = numberText(input, event);
    editing.current = { start: value, sent: value, ...editing.current, text };
    setDraft(text);
    // "-"처럼 아직 숫자가 아닌 글자도 빈 문자열로 온다(badInput). 지운 것과 가른다
    if (text === '') {
      if (allowEmpty && !input.validity.badInput) report(null);
    } else if (Number(text) === fitNumber(Number(text), min, max, integer)) report(Number(text));
  };

  /** 고치기를 끝낸다: 범위에 맞추고, 비웠으면(빈칸을 받지 않을 때) 시작할 때 값으로 되돌린다 */
  const finish = () => {
    const e = editing.current;
    if (!e) return;
    if (e.text !== '') report(fitNumber(Number(e.text), min, max, integer));
    else if (!allowEmpty) report(e.start);
    editing.current = null;
  };
  // 치는 중에 칸이 사라져도(Esc로 드로어를 닫는 등) 떠난 것과 같게 끝낸다
  const finishRef = useRef(finish);
  finishRef.current = finish;
  useEffect(() => () => finishRef.current(), []);

  const leave = (input: HTMLInputElement) => {
    if (!editing.current) return;
    finish();
    // 숫자가 아닌 글자는 value가 빈 문자열이라 다시 그려도 화면에 남을 수 있어 직접 지운다
    if (input.validity.badInput) input.value = '';
    setDraft(null);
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
          onInput={(e) => edit(e.currentTarget, e)}
          onBlur={(e) => leave(e.currentTarget)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') leave(e.currentTarget);
            onKeyDown?.(e);
          }}
        />
      )}
    </Field>
  );
}
