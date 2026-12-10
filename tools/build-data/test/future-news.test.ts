import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readJson } from '../src/util';
import {
  classifyNotice,
  htmlToText,
  mapCards,
  noticesToEvents,
  parseCourse,
  parseRaceSchedule,
  periodFromText,
  type NewsNotice,
} from '../src/future/news';

/** 실제 umamusume.jp 공지 표본(collect future-news 결과에서 고름, 본문만·개인정보 없음) */
const sample = readJson(path.join(__dirname, 'fixtures/future-news-sample.json')) as {
  items: NewsNotice[];
};
const byId = (id: number) => sample.items.find((n) => n.id === id)!;

describe('일본 공식 공지 분류', () => {
  it.each([
    ['レースイベント「チャンピオンズミーティング CLASSIC」開催！', 'champions-meeting'],
    ['レースイベント「リーグ オブ ヒーローズ」開催！', 'league-of-heroes'],
    ['ストーリーイベント「寒星、灯るインバリアント」開催！', 'story-event'],
    ['育成ウマ娘&サポートカード新登場！ピックアップガチャ開催！', 'gacha'],
    ['新育成シナリオ「朋、史解き　―午式駿大祭―」開幕！', 'scenario'],
    ['イベント「マスターズチャレンジ」期間限定レース開催中！', 'masters-challenge'],
  ])('%s → %s', (title, kind) => {
    expect(classifyNotice({ title, label: 1 })).toBe(kind);
  });

  it.each([
    'ストーリーイベント「寒星、灯るインバリアント」開催決定！',
    '【予告】育成ウマ娘&サポートカード新登場！ピックアップガチャ開催決定！',
    'アップデートのお知らせ【12/4 11:00公開】',
    '12/7より実施中の緊急メンテナンスに関するお知らせ',
  ])('건너뜀: %s', (title) => {
    expect(classifyNotice({ title, label: 1 })).toBeNull();
  });
});

describe('본문 읽기', () => {
  it('이벤트 기간은 공지 게시 기간이 아니라 본문에서', () => {
    const n = byId(3583);
    expect(n.toAt).toBe('2027-02-28 23:59:59'); // 공지 게시 기간
    expect(periodFromText(n.text, n.postAt)).toEqual({ from: '2026-11-30', to: '2026-12-11' });
  });

  it('연말 공지의 다음 해 날짜', () => {
    expect(periodFromText('12/26 12:00 ～ 1/5 11:59', '2026-12-20 12:00:00')).toEqual({
      from: '2026-12-26',
      to: '2027-01-05',
    });
  });

  it('코스', () => {
    expect(parseCourse('中山 芝 2500m（長距離） 右・内')).toEqual({
      trackName: '나카야마',
      distance: 2500,
      ground: 'turf',
    });
    expect(parseCourse('船橋 ダート 2400m（中距離）')).toEqual({
      trackName: '후나바시',
      distance: 2400,
      ground: 'dirt',
    });
    expect(parseCourse('芝 マイル')).toBeNull();
  });

  it('HTML → 텍스트', () => {
    expect(htmlToText('a<br>b<h2 class="x">c</h2>&amp;d')).toBe('a\nb\nc\n&d');
  });

  it('카드 이름은 칭호까지 맞을 때만, 본문 순서', () => {
    const cards = [
      { id: '1', kind: 'support' as const, ja: '[あたたかな影を並べて]ビリーヴ', ko: '빌리브' },
      { id: '2', kind: 'card' as const, ja: 'ビリーヴ', ko: '칭호 없음' },
    ];
    expect(mapCards(byId(3583).text, cards).map((c) => c.id)).toEqual(['1']);
  });
});

describe('반년 대전 레이스 일정 공지', () => {
  const events = parseRaceSchedule(byId(3576), '2026-12-10');
  it('대회 6개, 날짜·코스', () => {
    expect(events).toHaveLength(6);
    expect(events[0]).toMatchObject({
      kind: 'champions-meeting',
      name: '챔피언스 미팅 LONG',
      dates: { jpDate: '2026-12-21' },
      course: { trackName: '나카야마', distance: 2500, ground: 'turf' },
    });
    expect(events[1]!.dates.jpDate).toBe('2027-01-25');
    expect(events[1]!.summary).toContain('하순');
    expect(events[2]).toMatchObject({
      kind: 'league-of-heroes',
      course: { trackName: '후나바시', ground: 'dirt' },
    });
    expect(events[3]!.summary).toContain('디버프 없음');
    expect(events[3]!.course).toEqual({ trackName: null, distance: null, ground: 'turf' });
  });
});

describe('공지 → 이벤트 항목', () => {
  const events = noticesToEvents(sample.items, { checkedAt: '2026-12-10' });
  it('출처 URL·확인일', () => {
    for (const e of events) {
      expect(e.sources[0]!.url).toMatch(/^https:\/\/umamusume\.jp\/news\/detail\/\?id=\d+$/);
      expect(e.sources[0]!.checkedAt).toBe('2026-12-10');
    }
  });
  it('개별 공지 대회는 코스와 기간', () => {
    const cm = events.find((e) => e.id === 'jp-3496')!;
    expect(cm).toMatchObject({
      kind: 'champions-meeting',
      name: '챔피언스 미팅 CLASSIC',
      dates: { jpDate: '2026-10-20' },
      durationDays: 6,
    });
    const loh = events.find((e) => e.id === 'jp-3545')!;
    expect(loh).toMatchObject({
      kind: 'league-of-heroes',
      dates: { jpDate: '2026-11-22' },
      durationDays: 9,
    });
  });
});

describe('수집 결과(sources/future/news-notices.json)', () => {
  const file = readJson(path.join(__dirname, '../sources/future/news-notices.json')) as {
    meta: { sources: { checkedAt: string }[] };
    items: NewsNotice[];
  };
  it('최근 6개월 공지에서 픽업·이벤트 추출', () => {
    const checkedAt = file.meta.sources[0]!.checkedAt;
    const events = noticesToEvents(file.items, { checkedAt });
    const kinds = new Set(events.map((e) => e.kind));
    for (const k of [
      'champions-meeting',
      'league-of-heroes',
      'story-event',
      'gacha',
      'legend-race',
    ])
      expect(kinds).toContain(k);
    const oldest = file.items.map((n) => n.postAt).sort()[0]!;
    const sixMonths = new Date(Date.parse(checkedAt) - 190 * 86_400_000).toISOString().slice(0, 10);
    expect(oldest >= sixMonths).toBe(true);
    expect(events.every((e) => e.sources[0]!.url && e.sources[0]!.checkedAt)).toBe(true);
  });
});
