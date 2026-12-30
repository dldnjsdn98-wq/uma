/**
 * 카드 유형 색(스피드·스태미나·파워·근성·지능·친구). 게임과 같은 뜻이라 두 테마가 함께 쓴다.
 * 이름 = 글자·아이콘 색, `-soft` = 그 뒤의 옅은 바탕. 둘은 4.5:1 이상이다(contrast.test.ts).
 */
export const TYPE_COLORS = {
  light: {
    'type-speed': '#2a57bd',
    'type-speed-soft': '#dfe7fb',
    'type-stamina': '#a83227',
    'type-stamina-soft': '#fbe3df',
    'type-power': '#8f4c00',
    'type-power-soft': '#fce8d0',
    'type-guts': '#a32360',
    'type-guts-soft': '#fbe0ec',
    'type-wit': '#17684f',
    'type-wit-soft': '#d9efe7',
    'type-friend': '#7a5310',
    'type-friend-soft': '#f6e8c8',
  },
  dark: {
    'type-speed': '#a9c2ff',
    'type-speed-soft': '#23345c',
    'type-stamina': '#ffb3a8',
    'type-stamina-soft': '#54251f',
    'type-power': '#ffc88a',
    'type-power-soft': '#4d3110',
    'type-guts': '#ffaed0',
    'type-guts-soft': '#521f38',
    'type-wit': '#8fdcc4',
    'type-wit-soft': '#143f33',
    'type-friend': '#f1c876',
    'type-friend-soft': '#443615',
  },
} as const;
