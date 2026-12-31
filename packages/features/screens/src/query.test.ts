import { describe, expect, it } from 'vitest';
import {
  addTags,
  cleanTag,
  columnsFor,
  filterScreens,
  gridWindow,
  phoneCell,
  tagCounts,
} from './query.ts';
import type { ScreenEntry } from './store.ts';

const entry = (i: number, over: Partial<ScreenEntry['value']> = {}): ScreenEntry => ({
  id: `s_${String(i).padStart(5, '0')}`,
  value: {
    mediaId: `m_${i}`,
    name: `shot-${i}.png`,
    createdAt: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString(),
    tags: i % 3 === 0 ? ['인자'] : i % 3 === 1 ? ['영수증', '인자'] : [],
    memo: i % 10 === 0 ? '챔미 우승' : '',
    width: 1080,
    height: 2340,
    size: 100,
    source: 'file',
    ...over,
  },
});

const many = (n: number) => Array.from({ length: n }, (_, i) => entry(i));

describe('filterScreens', () => {
  it('기본은 최신순, old면 오래된 순', () => {
    const list = many(5);
    expect(filterScreens(list, {}).map((e) => e.id)[0]).toBe('s_00004');
    expect(filterScreens(list, { sort: 'old' }).map((e) => e.id)[0]).toBe('s_00000');
  });
  it('태그는 모두 가진 항목만', () => {
    const r = filterScreens(many(9), { tags: ['영수증', '인자'] });
    expect(r.map((e) => e.id).sort()).toEqual(['s_00001', 's_00004', 's_00007']);
  });
  it('이름·메모·태그를 검색한다(초성 포함)', () => {
    const list = many(30);
    expect(filterScreens(list, { text: '챔미' })).toHaveLength(3);
    expect(filterScreens(list, { text: 'ㅇㅅㅈ' }).length).toBe(10);
    expect(filterScreens(list, { text: 'shot-29' })).toHaveLength(1);
  });
  it('완료 기준 2: 1000장(×5) 검색·정렬이 충분히 빠르다', () => {
    const list = many(5000);
    // 다른 작업이 끼어든 회에 흔들리지 않게 가장 빠른 회로 본다(코드가 느려지면 모든 회가 느려진다)
    const times = Array.from({ length: 10 }, () => {
      const t0 = performance.now();
      filterScreens(list, { text: '우승', tags: ['인자'] });
      return performance.now() - t0;
    });
    expect(Math.min(...times)).toBeLessThan(50);
  });
});

describe('tags', () => {
  it('개수 많은 순', () => {
    expect(tagCounts(many(6))).toEqual([
      { tag: '인자', count: 4 },
      { tag: '영수증', count: 2 },
    ]);
  });
  it('정리·중복 제거·상한', () => {
    expect(cleanTag('  #인자  작 ')).toBe('인자 작');
    expect(cleanTag('###')).toBeNull();
    expect(addTags(['a'], 'a, b,\nc')).toEqual(['a', 'b', 'c']);
    expect(addTags([], Array.from({ length: 20 }, (_, i) => `t${i}`).join(','))).toHaveLength(12);
  });
});

describe('gridWindow', () => {
  it('보이는 줄과 위아래 여유만 그린다', () => {
    const w = gridWindow({
      count: 1000,
      columns: 6,
      rowHeight: 160,
      scrollTop: 1600,
      viewport: 800,
      overscan: 1,
    });
    // 10번째 줄부터 보임 → 9번째 줄부터 그림, 15번째 줄까지(5줄 + 여유 1)
    expect(w).toEqual({ start: 54, end: 96, offset: 1440, total: 167 * 160 });
  });
  it('격자가 아직 아래에 있으면 처음부터', () => {
    const w = gridWindow({ count: 10, columns: 4, rowHeight: 100, scrollTop: -300, viewport: 500 });
    expect(w.start).toBe(0);
    expect(w.end).toBe(10); // 보이는 2줄 + 여유 → 3줄 모두
  });
  it('빈 목록', () => {
    expect(
      gridWindow({ count: 0, columns: 3, rowHeight: 10, scrollTop: 0, viewport: 100 }),
    ).toEqual({ start: 0, end: 0, offset: 0, total: 0 });
  });
  it('1000장이어도 그리는 수는 화면 크기에 비례', () => {
    const w = gridWindow({
      count: 1000,
      columns: 8,
      rowHeight: 170,
      scrollTop: 50_000,
      viewport: 1000,
    });
    expect(w.end - w.start).toBeLessThanOrEqual(8 * 11);
  });
  it('열 수', () => {
    expect(columnsFor(800, 112, 12)).toBe(6);
    expect(columnsFor(50, 112, 12)).toBe(1);
  });
  it('폰: 세 칸으로 채우고, 너무 좁으면 두 칸으로 둔다', () => {
    const columns = (width: number) => columnsFor(width, phoneCell(width, 112, 12, 96), 12);
    // 본문 폭은 화면 폭 - 좌우 여백 32: 390, 360, 340, 280
    expect([358, 328, 308, 248].map(columns)).toEqual([3, 3, 2, 2]);
    expect(columns(608)).toBe(5); // 큰 폰은 칸을 줄이지 않는다
  });
});
