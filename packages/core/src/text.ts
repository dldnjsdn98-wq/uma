/**
 * 검색용 텍스트 정규화. 현행의 검색 3종(단순 includes, NFKC+공백 제거, trim+includes)을 하나로 합친다.
 * - NFKC 정규화, 소문자화, 공백·구두점 일부 제거
 * - 한글 초성 검색: "ㅅㅍㅅㅋ" → "스페셜 위크"
 */

const CHOSEONG = [
  'ㄱ',
  'ㄲ',
  'ㄴ',
  'ㄷ',
  'ㄸ',
  'ㄹ',
  'ㅁ',
  'ㅂ',
  'ㅃ',
  'ㅅ',
  'ㅆ',
  'ㅇ',
  'ㅈ',
  'ㅉ',
  'ㅊ',
  'ㅋ',
  'ㅌ',
  'ㅍ',
  'ㅎ',
] as const;

const HANGUL_BASE = 0xac00;
const HANGUL_LAST = 0xd7a3;
const JUNG_JONG = 21 * 28;

/** NFKC는 호환 자모(ㅅ)를 첫소리 자모(ᄉ, U+1109)로 바꾼다 → 다시 호환 자모로 */
const CONJOINING_CHOSEONG = /[\u1100-\u1112]/g;

const STRIP = /[\s··・.,'"`~!?()[\]{}\-_/\\|:;]+/g;

/** 비교용으로 정규화한다(NFKC, 소문자, 공백·구두점 제거). */
export function normalizeText(input: string): string {
  return input
    .normalize('NFKC')
    .replace(CONJOINING_CHOSEONG, (ch) => CHOSEONG[ch.charCodeAt(0) - 0x1100]!)
    .toLowerCase()
    .replace(STRIP, '');
}

/** 완성형 한글을 초성으로 바꾼다. 한글이 아닌 글자는 그대로 둔다. */
export function toChoseong(input: string): string {
  let out = '';
  for (const ch of input) {
    const code = ch.codePointAt(0)!;
    if (code >= HANGUL_BASE && code <= HANGUL_LAST) {
      out += CHOSEONG[Math.floor((code - HANGUL_BASE) / JUNG_JONG)];
    } else {
      out += ch;
    }
  }
  return out;
}

const CHOSEONG_ONLY = /^[ㄱ-ㅎ]+$/;

/** 질의가 초성만으로 이루어졌는지. */
export function isChoseongQuery(query: string): boolean {
  return CHOSEONG_ONLY.test(normalizeText(query));
}

/**
 * 질의가 대상 문자열(또는 별칭) 중 하나에 맞는지 판정한다.
 * 빈 질의는 항상 맞는다.
 */
export function matchText(query: string, targets: string | readonly string[]): boolean {
  const q = normalizeText(query);
  if (!q) return true;
  const list = typeof targets === 'string' ? [targets] : targets;
  const chosung = CHOSEONG_ONLY.test(q);
  for (const t of list) {
    const n = normalizeText(t);
    if (n.includes(q)) return true;
    if (chosung && toChoseong(n).includes(q)) return true;
  }
  return false;
}
