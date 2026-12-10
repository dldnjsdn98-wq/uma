// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FactorCatalogFile } from '@uma/schema/data';
import { classifyFactor, factorCatalog } from './catalog.ts';
import {
  DEFAULT_SETTINGS,
  matchesFriend,
  recentCutoff,
  sanitizeSettings,
  summarizeFriend,
  type FilterSettings,
} from './filter.ts';
import { parseDisplayDate, parseFriendList, parseFriendSection, safePortraitSrc } from './parse.ts';
import type { FriendRecord } from './types.ts';

const FIXTURE = resolve(
  import.meta.dirname,
  '../../../../fixtures/inven-friends/friends-sample.html',
);
const BASE = 'https://uma.inven.co.kr/dataninfo/friends/';

const HTML = readFileSync(FIXTURE, 'utf8');
function loadFixture() {
  return parseFriendList(new DOMParser().parseFromString(HTML, 'text/html'), BASE);
}

const byId = (id: string) => {
  const hit = loadFixture().items.find((i) => i.record.id === id);
  if (!hit) throw new Error(`fixture에 ${id}가 없다`);
  return hit.record;
};

const settings = (patch: Partial<FilterSettings> = {}): FilterSettings => ({
  ...structuredClone(DEFAULT_SETTINGS),
  minWhite: 0,
  minG1: 0,
  recent: false,
  ...patch,
});

describe('parseFriendList (인벤 HTML fixture)', () => {
  it('게시물 6건을 읽는다', () => {
    const { items, failed } = loadFixture();
    expect(failed).toBe(0);
    expect(items.map((i) => i.record.id)).toEqual([
      '900001',
      '900002',
      '900003',
      '900004',
      '900005',
      '900006',
    ]);
  });

  it('대표·부모 초상화와 GⅠ 승수, 날짜, 서포트를 읽는다', () => {
    const r = byId('900001');
    expect(r.date).toBe('2026-12-10');
    expect(r.main).toMatchObject({ name: '티엠 오페라 오', g1Wins: 22 });
    expect(r.main.src).toMatch(/^https:\/\/static\.inven\.co\.kr\/.*\/uma\/charaicon\//);
    expect(r.parents.map((p) => [p.name, p.g1Wins])).toEqual([
      ['오르페브르', 22],
      ['엘 콘도르 파사', 23],
    ]);
    expect(r.supports).toHaveLength(6);
  });

  it('인자 줄: 인벤 분류, 대표 별, 전체 별', () => {
    const r = byId('900001');
    expect(r.factors).toHaveLength(61);
    expect(r.factors.find((f) => f.name === '스태미나')).toMatchObject({
      kind: 'st',
      main: 2,
      total: 4,
    });
    expect(r.factors.find((f) => f.name === '뒷심')).toMatchObject({
      kind: 'co-sk',
      main: 3,
      total: 5,
    });
    expect(r.factors.find((f) => f.name === '파워')).toMatchObject({ main: 0, total: 2 });
    // 대표 보기(representative-view) 줄은 중복으로 읽지 않는다
    expect(new Set(r.factors.map((f) => f.key)).size).toBe(r.factors.length);
  });

  it('승수 표시가 없는 게시물은 GⅠ 미확인(null)', () => {
    const r = byId('900002');
    expect(r.main.g1Wins).toBeNull();
    expect(r.parents.every((p) => p.g1Wins === null)).toBe(true);
  });

  it('닉네임·친구코드를 결과에 담지 않는다', () => {
    const json = JSON.stringify(loadFixture().items.map((i) => i.record));
    expect(json).not.toContain('익명');
    expect(json).not.toContain('000000000000');
  });

  it('인자가 없는 게시물은 실패로 센다', () => {
    const doc = new DOMParser().parseFromString(
      '<section data-article-idx="1"><div class="char"></div></section><section data-article-idx="x"></section>',
      'text/html',
    );
    expect(parseFriendList(doc)).toEqual({ items: [], failed: 2 });
  });
});

describe('parse 보조 함수', () => {
  it('safePortraitSrc는 인벤 초상화 주소만 통과시킨다', () => {
    const ok = 'https://static.inven.co.kr/image_2011/site_image/uma/charaicon/charaicon_1.png?v=1';
    expect(safePortraitSrc(ok)).toBe(ok);
    expect(safePortraitSrc(ok.replace('https', 'http'))).toBeNull();
    expect(safePortraitSrc('https://evil.example/uma/charaicon/x.png')).toBeNull();
    expect(safePortraitSrc('https://static.inven.co.kr/other/x.png')).toBeNull();
    expect(safePortraitSrc('javascript:alert(1)')).toBeNull();
    expect(safePortraitSrc(null)).toBeNull();
  });

  it('parseDisplayDate', () => {
    expect(parseDisplayDate('2026-12-10 17:21:41')).toBe('2026-12-10');
    expect(parseDisplayDate('2026-12-10')).toBe('2026-12-10');
    expect(parseDisplayDate('2026-02-30')).toBeNull();
    expect(parseDisplayDate('어제')).toBeNull();
  });

  it('section 하나만 따로 읽을 수 있다', () => {
    const el = document.createElement('section');
    el.setAttribute('data-article-idx', '7');
    el.innerHTML =
      '<ul><li class="total-view co-sk"><span class="factor-name-text">코너 달인○</span>' +
      '<span class="factor-stars" aria-label="대표 2"></span><span class="factor-count">(전체 5)</span></li></ul>';
    expect(parseFriendSection(el)?.factors[0]).toMatchObject({ kind: 'co-sk', main: 2, total: 5 });
  });
});

describe('인자 분류 사전(T01)', () => {
  it('스키마에 맞는다', () => {
    expect(FactorCatalogFile.safeParse(factorCatalog).success).toBe(true);
  });

  it('기타 인자는 사전으로 세부 분류하고, 없으면 인벤 분류를 쓴다', () => {
    expect(classifyFactor('더트 유전자', 'ot-sk')).toBe('유전자');
    expect(classifyFactor('반시계(좌) 방향 각성', 'ot-sk')).toBe('각성');
    expect(classifyFactor('S2000', 'ot-sk')).toBe('히든');
    expect(classifyFactor("L'Arc・강심장", 'ot-sk')).toBe('기타 인자');
    expect(classifyFactor('코너 달인○', 'co-sk')).toBe('공통 스킬');
  });
});

describe('summarizeFriend', () => {
  it('대표만: 흰인자 = 공통 스킬 + 경기 + 기타 + 시나리오(별 1 이상)', () => {
    const s = summarizeFriend(byId('900001'), classifyFactor, 'main');
    expect(s.complete).toBe(true);
    expect(s.byKind['co-sk']?.types).toBe(10);
    expect(s.byKind.ga?.types).toBe(7);
    expect(s.byKind.sc?.types).toBe(1);
    expect(s.byKind['ot-sk']?.types).toBe(5);
    expect(s.whiteTypes).toBe(10 + 7 + 1 + 5);
    expect(s.skillTypes).toBe(10);
  });

  it('대표+부모: 같은 이름은 1종, 별은 인벤 전체 값', () => {
    const r = byId('900001');
    const s = summarizeFriend(r, classifyFactor, 'total');
    const whites = r.factors.filter((f) => ['co-sk', 'ga', 'sc', 'ot-sk'].includes(f.kind));
    expect(s.whiteTypes).toBe(whites.length);
    expect(s.whiteStars).toBe(whites.reduce((n, f) => n + (f.total ?? 0), 0));
  });

  it('별 표시가 빠진 줄이 있으면 개수는 미확인', () => {
    const r = byId('900001');
    const broken: FriendRecord = {
      ...r,
      factors: [{ ...r.factors[0]!, main: null }, ...r.factors.slice(1)],
    };
    const s = summarizeFriend(broken, classifyFactor, 'main');
    expect(s.complete).toBe(false);
    expect(s.whiteTypes).toBeNull();
    expect(matchesFriend(s, settings({ minWhite: 1 }), '')).toBe(false);
    expect(matchesFriend(s, settings(), '')).toBe(true);
  });
});

describe('matchesFriend', () => {
  const summary = (id: string, scope: 'main' | 'total' = 'main') =>
    summarizeFriend(byId(id), classifyFactor, scope);

  it('흰인자 최소 종류 수', () => {
    expect(matchesFriend(summary('900001'), settings({ minWhite: 23 }), '')).toBe(true);
    expect(matchesFriend(summary('900001'), settings({ minWhite: 24 }), '')).toBe(false);
    expect(
      matchesFriend(summary('900001', 'total'), settings({ minWhite: 40, scope: 'total' }), ''),
    ).toBe(true);
  });

  it('공통 스킬 최소 종류 수', () => {
    expect(matchesFriend(summary('900001'), settings({ minSkills: 10 }), '')).toBe(true);
    expect(matchesFriend(summary('900001'), settings({ minSkills: 11 }), '')).toBe(false);
  });

  it('GⅠ 승수: 대표 / 대표·부모 각각, 미확인은 통과하지 않음', () => {
    expect(matchesFriend(summary('900001'), settings({ minG1: 22 }), '')).toBe(true);
    expect(matchesFriend(summary('900001'), settings({ minG1: 23 }), '')).toBe(false);
    expect(matchesFriend(summary('900001'), settings({ minG1: 22, g1Scope: 'each' }), '')).toBe(
      true,
    );
    expect(matchesFriend(summary('900001'), settings({ minG1: 23, g1Scope: 'each' }), '')).toBe(
      false,
    );
    expect(matchesFriend(summary('900002'), settings({ minG1: 1 }), '')).toBe(false);
    expect(matchesFriend(summary('900002'), settings({ minG1: 0 }), '')).toBe(true);
  });

  it('기간: 시작일 이후 표시일만', () => {
    expect(matchesFriend(summary('900005'), settings(), '2026-10-10')).toBe(false); // 2026-08-20
    expect(matchesFriend(summary('900004'), settings(), '2026-10-11')).toBe(true); // 경계 포함
    expect(matchesFriend(summary('900004'), settings(), '2026-10-12')).toBe(false);
    const noDate = { ...summary('900001'), record: { ...byId('900001'), date: null } };
    expect(matchesFriend(noDate, settings(), '2026-01-01')).toBe(false);
  });

  it('청·적인자: 종류와 집계 범위의 최소 별', () => {
    const main = summary('900001');
    const total = summary('900001', 'total');
    // 대표 청인자는 스태미나★2(전체 4), 적인자는 중거리★2
    expect(matchesFriend(main, settings({ blue: { name: '스태미나', minStars: 2 } }), '')).toBe(
      true,
    );
    expect(matchesFriend(main, settings({ blue: { name: '스태미나', minStars: 3 } }), '')).toBe(
      false,
    );
    expect(matchesFriend(main, settings({ blue: { name: '파워', minStars: 0 } }), '')).toBe(false);
    expect(
      matchesFriend(total, settings({ scope: 'total', blue: { name: '파워', minStars: 2 } }), ''),
    ).toBe(true);
    expect(
      matchesFriend(
        total,
        settings({ scope: 'total', blue: { name: '스태미나', minStars: 4 } }),
        '',
      ),
    ).toBe(true);
    expect(matchesFriend(main, settings({ blue: { name: '', minStars: 2 } }), '')).toBe(true);
    expect(matchesFriend(main, settings({ red: { name: '중거리', minStars: 2 } }), '')).toBe(true);
    expect(matchesFriend(main, settings({ red: { name: '더트', minStars: 1 } }), '')).toBe(false);
    expect(
      matchesFriend(total, settings({ scope: 'total', red: { name: '더트', minStars: 4 } }), ''),
    ).toBe(true);
  });

  it('기본 조건은 대표만·흰 30종·GⅠ 18승·최근 2개월', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      scope: 'main',
      minWhite: 30,
      minSkills: 0,
      minG1: 18,
      g1Scope: 'main',
      recent: true,
    });
  });
});

describe('recentCutoff (KST 달력 2개월)', () => {
  it('같은 날짜로 2개월 전', () => {
    expect(recentCutoff(new Date('2026-10-29T03:00:00+09:00'))).toBe('2026-08-29');
  });
  it('KST 자정 기준으로 날짜를 정한다', () => {
    // UTC 12-31 15:30 = KST 2027-01-01 00:30
    expect(recentCutoff(new Date('2026-12-31T15:30:00Z'))).toBe('2026-11-01');
    expect(recentCutoff(new Date('2026-12-31T14:30:00Z'))).toBe('2026-10-31');
  });
  it('그 달에 없는 날은 말일로', () => {
    expect(recentCutoff(new Date('2026-04-30T12:00:00+09:00'))).toBe('2026-02-28');
    expect(recentCutoff(new Date('2027-01-15T12:00:00+09:00'))).toBe('2026-11-15');
  });
});

describe('sanitizeSettings', () => {
  it('모르는 값은 기본값, 범위 밖은 자른다', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(
      sanitizeSettings({
        scope: 'total',
        minWhite: 5000,
        minSkills: -3,
        minG1: 'x',
        g1Scope: 'each',
        recent: false,
        blue: { name: '스피드', minStars: 99 },
        red: { name: '<img>', minStars: 2.7 },
      }),
    ).toEqual({
      scope: 'total',
      minWhite: 999,
      minSkills: 0,
      minG1: 18,
      g1Scope: 'each',
      recent: false,
      blue: { name: '스피드', minStars: 9 },
      red: { name: '', minStars: 2 },
    });
  });
});
