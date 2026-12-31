/** 낱말 + 예요·이에요. 마지막 글자의 받침으로 고른다 */
export const be = (word: string): string =>
  word + ((word.charCodeAt(word.length - 1) - 0xac00) % 28 > 0 ? '이에요' : '예요');
