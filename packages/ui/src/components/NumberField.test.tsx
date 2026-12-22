// @vitest-environment jsdom
import { useState } from 'preact/hooks';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { fitNumber, NumberField } from './NumberField.tsx';

/** 값을 실제로 들고 있는 화면처럼: 알린 값을 다시 value로 넘긴다 */
function setup(initial: number, extra: { min?: number; max?: number; step?: number } = {}) {
  const onChange = vi.fn<(v: number) => void>();
  function Host() {
    const [value, setValue] = useState(initial);
    return (
      <NumberField
        label="거리"
        min={100}
        max={4000}
        {...extra}
        value={value}
        onChange={(v) => {
          onChange(v);
          setValue(v);
        }}
      />
    );
  }
  render(<Host />);
  const input = screen.getByLabelText<HTMLInputElement>('거리');
  /** 모두 지우고 한 글자씩 친다 */
  const type = (text: string) => {
    for (let i = 1; i <= text.length; i++)
      fireEvent.input(input, { target: { value: text.slice(0, i) } });
  };
  return { input, type, onChange };
}

function setupOptional(initial: number | null) {
  const onChange = vi.fn<(v: number | null) => void>();
  function Host() {
    const [value, setValue] = useState(initial);
    return (
      <NumberField
        label="돌파"
        min={0}
        max={4}
        allowEmpty
        value={value}
        onChange={(v) => {
          onChange(v);
          setValue(v);
        }}
      />
    );
  }
  render(<Host />);
  return { input: screen.getByLabelText<HTMLInputElement>('돌파'), onChange };
}

describe('NumberField', () => {
  afterEach(cleanup);

  it('치는 동안 글자를 바꾸지 않는다(1800이 4000이 되던 문제)', () => {
    const { input, type, onChange } = setup(2200);
    type('1800');
    expect(input.value).toBe('1800');
    // 범위에 맞는 중간 값만 알린다: 1과 18은 최솟값보다 작다
    expect(onChange.mock.calls.flat()).toEqual([180, 1800]);
    fireEvent.blur(input);
    expect(input.value).toBe('1800');
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('범위를 벗어난 값은 칸을 떠날 때 맞춘다', () => {
    const { input, type, onChange } = setup(2200);
    type('9');
    expect(input.value).toBe('9');
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(input);
    expect(input.value).toBe('100');
    expect(onChange.mock.calls.flat()).toEqual([100]);
  });

  it('Enter로도 맞추고, 떠날 때 다시 알리지 않는다', () => {
    const { input, type, onChange } = setup(2200);
    type('9000');
    expect(onChange.mock.calls.flat()).toEqual([900]);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input.value).toBe('4000');
    fireEvent.blur(input);
    expect(onChange.mock.calls.flat()).toEqual([900, 4000]);
  });

  it('비운 채 떠나면 원래 값으로 돌아간다', () => {
    const { input, onChange } = setup(2200);
    fireEvent.input(input, { target: { value: '' } });
    expect(input.value).toBe('');
    fireEvent.blur(input);
    expect(input.value).toBe('2200');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('한 글자씩 지우고 떠나도 중간 값이 남지 않는다', () => {
    const { input, onChange } = setup(2200);
    for (const text of ['220', '22', '2', '']) fireEvent.input(input, { target: { value: text } });
    expect(onChange.mock.calls.flat()).toEqual([220]);
    fireEvent.blur(input);
    expect(onChange.mock.calls.flat()).toEqual([220, 2200]);
    expect(input.value).toBe('2200');
  });

  it('치는 중에 칸이 사라져도 범위에 맞춰 알린다', () => {
    const { type, onChange } = setup(2200);
    type('9000');
    cleanup();
    expect(onChange.mock.calls.flat()).toEqual([900, 4000]);
  });

  it('고치는 중에 밖에서 값이 바뀌면 떠날 때 그 값을 보인다', () => {
    const onChange = vi.fn();
    const field = (value: number) => (
      <NumberField label="거리" min={100} max={4000} value={value} onChange={onChange} />
    );
    const { rerender } = render(field(2200));
    const input = screen.getByLabelText<HTMLInputElement>('거리');
    fireEvent.input(input, { target: { value: '1800' } });
    rerender(field(1200));
    expect(input.value).toBe('1800');
    fireEvent.blur(input);
    expect(input.value).toBe('1200');
    expect(onChange.mock.calls.flat()).toEqual([1800]);
  });

  it('고치지 않고 떠나면 알리지 않는다(저장된 값이 범위 밖이어도)', () => {
    const { input, onChange } = setup(9999);
    fireEvent.focus(input);
    fireEvent.blur(input);
    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe('9999');
  });

  it('고쳤다가 처음 값으로 되돌리면 처음 값을 알린다', () => {
    const { input, onChange } = setup(500);
    fireEvent.input(input, { target: { value: '5000' } });
    fireEvent.input(input, { target: { value: '600' } });
    fireEvent.input(input, { target: { value: '500' } });
    fireEvent.blur(input);
    expect(onChange.mock.calls.flat()).toEqual([600, 500]);
    expect(input.value).toBe('500');
  });

  it('정수 칸은 떠날 때 반올림하고, 소수 칸은 소수를 바로 알린다', () => {
    const whole = setup(200);
    fireEvent.input(whole.input, { target: { value: '150.6' } });
    expect(whole.onChange).not.toHaveBeenCalled();
    fireEvent.blur(whole.input);
    expect(whole.onChange.mock.calls.flat()).toEqual([151]);
    expect(fitNumber(0.35, 0, 1, false)).toBe(0.35);
    expect(fitNumber(1.35, 0, 1, false)).toBe(1);
  });

  it('allowEmpty: 비우면 null, 화면에는 빈칸', () => {
    const { input, onChange } = setupOptional(3);
    fireEvent.input(input, { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith(null);
    fireEvent.blur(input);
    expect(input.value).toBe('');
    fireEvent.input(input, { target: { value: '7' } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenLastCalledWith(4);
    expect(input.value).toBe('4');
  });
});
