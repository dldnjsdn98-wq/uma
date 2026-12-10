import { describe, expect, it } from 'vitest';
import { isChoseongQuery, matchText, normalizeText, toChoseong } from './text.ts';

describe('normalizeText', () => {
  it('공백·구두점·전각을 정리한다', () => {
    expect(normalizeText(' 스페셜 위크 ')).toBe('스페셜위크');
    expect(normalizeText('ＳＳＲ')).toBe('ssr');
    expect(normalizeText('[웨딩] 마루젠스키')).toBe('웨딩마루젠스키');
  });
});

describe('toChoseong', () => {
  it('한글만 초성으로 바꾼다', () => {
    expect(toChoseong('스페셜위크A')).toBe('ㅅㅍㅅㅇㅋA');
  });
});

describe('matchText', () => {
  it('공백을 무시한다', () => {
    expect(matchText('스페셜위크', '스페셜 위크')).toBe(true);
    expect(matchText('셜 위', '스페셜위크')).toBe(true);
  });
  it('초성으로 찾는다', () => {
    expect(isChoseongQuery('ㅅㅍㅅ')).toBe(true);
    expect(matchText('ㅅㅍㅅ', '스페셜 위크')).toBe(true);
    expect(matchText('ㅅㅍㅋ', '스페셜 위크')).toBe(false);
  });
  it('별칭 중 하나라도 맞으면 참', () => {
    expect(matchText('스페', ['Special Week', '스페셜 위크'])).toBe(true);
  });
  it('빈 질의는 모두 맞는다', () => {
    expect(matchText('  ', '무엇이든')).toBe(true);
  });
});
