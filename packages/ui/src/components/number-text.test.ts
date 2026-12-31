import { describe, expect, it } from 'vitest';
import { trimLeadingZeros } from './number-text.ts';

const typed = (text: string, data: string | null, inputType = 'insertText') =>
  trimLeadingZeros(text, { inputType, data });

describe('trimLeadingZeros', () => {
  it('숫자를 넣으면 앞의 0을 뗀다', () => {
    expect(typed('03', '3')).toBe('3');
    expect(typed('-03', '3')).toBe('-3');
    expect(typed('003', '3')).toBe('3');
    expect(typed('03.5', '3')).toBe('3.5');
    expect(typed('00', '0')).toBe('0');
    expect(typed('007', null, 'insertFromPaste')).toBe('7');
  });

  it('소수의 0과 하나뿐인 0은 그대로', () => {
    expect(typed('0.5', '5')).toBe('0.5');
    expect(typed('0', '0')).toBe('0');
    expect(typed('', '-')).toBe('');
  });

  it('고치는 중간 모습은 건드리지 않는다', () => {
    expect(typed('05', '0')).toBe('05'); // 5 앞에 "0."을 넣는 중
    expect(typed('00', null, 'deleteContentForward')).toBe('00'); // 100에서 1을 지움
  });
});
