import { describe, expect, it } from 'vitest';
import { matchItem } from './search.ts';

const special = {
  id: '100101',
  display: { name: '스페셜 위크', title: '[스페셜 드리머]' },
  nameJa: 'スペシャルウィーク',
  titleJa: '[スペシャルドリーマー]',
  nameEn: 'Special Week',
};
const suzuka = {
  id: '100202',
  display: { name: '사일런스 스즈카', title: '[수영복]' },
  nameJa: 'サイレンススズカ',
  titleJa: '[水着]',
};

describe('보유 검색', () => {
  it('공백을 무시한다', () => {
    expect(matchItem('스페셜위크', special)).toBe(true);
    expect(matchItem('스페셜 위크', special)).toBe(true);
    expect(matchItem(' 스 페 셜 ', special)).toBe(true);
  });

  it('초성으로 찾는다', () => {
    expect(matchItem('ㅅㅍㅅㅇㅋ', special)).toBe(true);
    expect(matchItem('ㅅㅍ ㅅㅇㅋ', special)).toBe(true);
    expect(matchItem('ㅅㅇㄹㅅ', suzuka)).toBe(true);
    expect(matchItem('ㄷㄹㅁ', special)).toBe(true); // 의상명 초성
    expect(matchItem('ㅌㅂ', special)).toBe(false);
  });

  it('이름과 의상을 붙여 써도 찾는다', () => {
    expect(matchItem('스페셜위크스페셜드리머', special)).toBe(true);
  });

  it('일본어·영어 이름, id, 별칭', () => {
    expect(matchItem('スペシャル', special)).toBe(true);
    expect(matchItem('special week', special)).toBe(true);
    expect(matchItem('SPECIALWEEK', special)).toBe(true);
    expect(matchItem('100101', special)).toBe(true);
    expect(matchItem('수스즈', suzuka)).toBe(true);
    expect(matchItem('수스즈', special)).toBe(false);
  });

  it('라인크래프트: 데이터 표기 "라인 크라프트"와 달라도 별칭으로 찾는다', () => {
    const rhein = {
      id: '110901',
      display: { name: '라인 크라프트', title: '[Dream Successor]' },
      nameJa: 'ラインクラフト',
      titleJa: '[Dream Successor]',
    };
    expect(matchItem('라인크래프트', rhein)).toBe(true);
    expect(matchItem('라인 크래프트', rhein)).toBe(true);
    expect(matchItem('라인크라프트', rhein)).toBe(true);
    expect(matchItem('라인크래프트', { ...rhein, id: '110902' })).toBe(true);
    expect(matchItem('라인크래프트', special)).toBe(false);
  });

  it('전각 문자도 정규화한다', () => {
    expect(matchItem('１００１０１', special)).toBe(true);
  });

  it('빈 질의는 모두 맞는다', () => {
    expect(matchItem('', special)).toBe(true);
    expect(matchItem('   ', special)).toBe(true);
  });
});
