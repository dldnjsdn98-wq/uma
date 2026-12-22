/** 게임 화면 글자를 흉내 내는 글꼴 */
export const FONT = 'WenQuanYi Zen Hei, Noto Sans CJK KR, sans-serif';

/** SVG 글자에 넣을 수 있게 특수문자를 바꾼다 */
export const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
