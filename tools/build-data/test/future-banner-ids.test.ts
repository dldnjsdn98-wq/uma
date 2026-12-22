import { describe, expect, it } from 'vitest';
import { bannerIds } from '../src/future/sheet';

/** 픽업 id(T14 결정 27): 이름 해시, 같은 이름만 시작일 순서로 -2·-3 */
describe('픽업 id', () => {
  const rows = [
    { name: '키타산+셀렉트 가챠', start: '2027-03-01' },
    { name: '복각 픽업', start: '2027-05-10' },
    { name: '스틸인러브+쓰굴비,근배겨', start: '2026-12-13' },
    { name: '복각 픽업', start: '2026-12-20' },
    { name: '복각 픽업', start: '2027-01-15' },
  ];
  const idOf = (rs: typeof rows) => {
    const ids = bannerIds(rs);
    return new Map(rs.map((r, i) => [`${r.name}@${r.start}`, ids[i]!]));
  };

  it('날짜가 들어가지 않고, 이름이 다르면 번호가 없다', () => {
    const ids = bannerIds(rows);
    for (const id of ids) expect(id).toMatch(/^b-[0-9a-f]{6}(-\d+)?$/);
    expect(ids[0]).not.toContain('-2');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('같은 이름은 시작일 순서로 번호를 붙인다', () => {
    const m = idOf(rows);
    const first = m.get('복각 픽업@2026-12-20')!;
    expect(m.get('복각 픽업@2027-01-15')).toBe(`${first}-2`);
    expect(m.get('복각 픽업@2027-05-10')).toBe(`${first}-3`);
  });

  it('데이터 순서를 섞어도 id가 같다', () => {
    const want = idOf(rows);
    const perms = [
      [...rows].reverse(),
      [rows[3]!, rows[0]!, rows[4]!, rows[2]!, rows[1]!],
      [rows[1]!, rows[4]!, rows[3]!, rows[2]!, rows[0]!],
    ];
    for (const p of perms) expect(idOf(p)).toEqual(want);
  });
});

describe('시트 문구 한국 서버 표기(UI 점검 #27)', () => {
  it('듀랜달 → 뒤랑달(보여 주는 이름만)', async () => {
    const { koName } = await import('../src/future/sheet');
    expect(koName('「신캐 스토리 4화」 - 듀랜달')).toBe('「신캐 스토리 4화」 - 뒤랑달');
    expect(koName('「신캐 스토리 4화」 - 원 바리아시옹')).toBe(
      '「신캐 스토리 4화」 - 윈 바리아시옹',
    );
    expect(koName('스틸 인 러브')).toBe('스틸 인 러브');
  });
});
