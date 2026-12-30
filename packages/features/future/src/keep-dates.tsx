/** `12월 13일`과 `12-24~12-27`은 한 덩어리다: 빈칸이나 붙임표에서 두 줄로 갈라지지 않게 감싼다 */
export const keepDates = (text: string) =>
  text
    .split(/(\d[\d~-]*-\d+|\d+월 \d+일)/)
    .map((part, i) => (i % 2 ? <span class="future-nowrap">{part}</span> : part));
