import type { ComponentChildren, JSX, RefObject } from 'preact';
import { useUniqueId } from './uid.ts';
import { IconButton } from './Button.tsx';
import { Icon } from './Icon.tsx';
import { numberText } from './number-text.ts';
import { HelpIcon } from './Tooltip.tsx';

type InputAttrs = Omit<JSX.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value' | 'ref'>;

export interface InputProps extends InputAttrs {
  value: string;
  onChange: (value: string) => void;
  inputRef?: RefObject<HTMLInputElement>;
}

/** 한 줄 입력. 값은 문자열로 주고받는다. `type="number"`면 앞의 0을 뗀다("03" → "3"). */
export function Input({ value, onChange, class: cls, inputRef, ...rest }: InputProps) {
  return (
    <input
      ref={inputRef}
      class={`uma-input${cls ? ` ${cls}` : ''}`}
      value={value}
      onInput={(e) => {
        const input = e.currentTarget;
        onChange(input.type === 'number' ? numberText(input, e) : input.value);
      }}
      {...rest}
    />
  );
}

export interface SearchInputProps extends Omit<InputProps, 'type'> {
  /** 스크린리더 이름(필수) */
  label: string;
}

/** 검색 입력: 돋보기 + 지우기 버튼. ESC로 지운다. */
export function SearchInput({
  label,
  value,
  onChange,
  placeholder = '검색',
  ...rest
}: SearchInputProps) {
  return (
    <div class="uma-search">
      <Icon name="search" />
      <Input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value) {
            e.preventDefault();
            e.stopPropagation();
            onChange('');
          }
        }}
        {...rest}
      />
      {value && (
        <IconButton
          class="uma-search__clear"
          icon="close"
          label="지우기"
          size="sm"
          onClick={() => onChange('')}
        />
      )}
    </div>
  );
}

export interface SelectOption<V extends string> {
  value: V;
  label: string;
  disabled?: boolean;
}

export interface SelectProps<V extends string> {
  value: V;
  onChange: (value: V) => void;
  options: readonly SelectOption<V>[];
  label?: string;
  disabled?: boolean;
  id?: string;
}

/** 목록에서 하나 고르기(기본 select). 항목이 많고 검색이 필요하면 Picker를 쓴다. */
export function Select<V extends string>({
  value,
  onChange,
  options,
  label,
  disabled,
  id,
}: SelectProps<V>) {
  return (
    <select
      id={id}
      class="uma-select"
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange((e.target as HTMLSelectElement).value as V)}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value} disabled={o.disabled}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ComponentChildren;
  disabled?: boolean;
}

export function Checkbox({ checked, onChange, label, disabled }: CheckboxProps) {
  return (
    <label class="uma-check">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange((e.target as HTMLInputElement).checked)}
      />
      <span>{label}</span>
    </label>
  );
}

export interface FieldProps {
  label: string;
  /** ⓘ 도움말(설명문 대신) */
  help?: string;
  error?: string;
  /** 컨트롤을 받는 함수: id를 넘겨 label과 잇는다 */
  children: (id: string) => ComponentChildren;
}

/** 라벨 + 컨트롤 + (ⓘ 도움말) + 오류 한 줄. */
export function Field({ label, help, error, children }: FieldProps) {
  const id = useUniqueId();
  return (
    <div class="uma-field">
      <span class="uma-field__label">
        <label for={id}>{label}</label>
        {help && <HelpIcon label={`${label} 도움말`}>{help}</HelpIcon>}
      </span>
      {children(id)}
      {error && (
        <span class="uma-field__error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
