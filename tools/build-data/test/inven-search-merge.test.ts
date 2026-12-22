import { describe, expect, it } from 'vitest';
import { mergeSearchEvents, type RawEvent } from '../src/collect/inven/fetch';

const ev = (name: string): RawEvent => ({
  name,
  content: [`<div class="word">(선택지 없음)</div>`],
});

describe('검색 결과로 상세 누락 이벤트 보충(30257 무인도발, 미래행)', () => {
  it('상세에 없는 이름만 뒤에 붙이고 보충 목록을 돌려준다', () => {
    const detail = [ev('① 드림은 점보 사이즈로!'), ev('네가 있었기에')];
    const search = new Map([
      ['네가 있었기에', ev('네가 있었기에')],
      ['무인도발, 미래행', ev('무인도발, 미래행')],
    ]);
    const r = mergeSearchEvents(detail, search);
    expect(r.events.map((e) => e.name)).toEqual([
      '① 드림은 점보 사이즈로!',
      '네가 있었기에',
      '무인도발, 미래행',
    ]);
    expect(r.added).toEqual(['무인도발, 미래행']);
  });

  it('검색 강조 태그가 남은 상세 이름도 같은 이름으로 본다', () => {
    const detail = [ev('<span class="highlight">무인도발</span>, 미래행')];
    const r = mergeSearchEvents(detail, new Map([['무인도발, 미래행', ev('무인도발, 미래행')]]));
    expect(r.added).toEqual([]);
    expect(r.events).toHaveLength(1);
  });

  it('검색 결과가 없으면 상세 그대로', () => {
    const detail = [ev('a')];
    expect(mergeSearchEvents(detail, undefined)).toEqual({ events: detail, added: [] });
  });
});
