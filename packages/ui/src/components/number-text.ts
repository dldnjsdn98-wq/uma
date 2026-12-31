/**
 * 숫자 칸(type="number")에 넣은 글자에서 쓸데없는 앞의 0을 뗀 글자. "0" 뒤에 3을 넣으면 "03" 대신 "3".
 *
 * 1~9를 넣었거나 전부 0일 때만 뗀다. 그래야 고치는 중간 모습을 건드리지 않는다:
 * 지웠을 때("100"에서 1을 지운 "00")와 앞에 "0."을 끼워 넣을 때("5" → "05" → "0.5")는 그대로 둔다.
 */
export function trimLeadingZeros(text: string, event: Pick<InputEvent, 'inputType' | 'data'>) {
  if (!event.inputType?.startsWith('insert')) return text;
  const typedZero = event.data?.endsWith('0') && !/^-?0+$/.test(text);
  return typedZero ? text : text.replace(/^(-?)0+(?=\d)/, '$1');
}

/** 방금 넣은 글자를 다듬어 칸에도 반영하고 돌려준다 */
export function numberText(input: HTMLInputElement, event: Event): string {
  const text = trimLeadingZeros(input.value, event as InputEvent);
  if (text !== input.value) input.value = text;
  return text;
}
