/**
 * 인벤 수집(fetchInven)과 리포트(buildReport)의 현재 동작을 고정한다.
 * 실제 캐시는 커밋하지 않으므로 작은 가짜 응답으로 분기를 모두 지나가게 한다.
 */
import { describe, expect, it } from 'vitest';
import type { InvenCache } from '../src/collect/inven/client';
import { fetchInven } from '../src/collect/inven/fetch';
import { normalizeInven } from '../src/collect/inven/index';
import { buildReport } from '../src/collect/inven/report';
import { LEGACY_DATA } from '../src/paths';

const AT = '2026-12-01T00:00:00.000Z';
const entry = <T>(response: T) => ({ fetchedAt: AT, request: {}, response });
const choice = (word: string, ...lines: string[]) =>
  `<div class="word">${word}</div><div class="reward">${lines.map((l) => `<div>${l}</div>`).join('')}</div>`;
const ev = (name: string, ...content: string[]) => ({ name, content });

const LIST = `
<dl class="umamusume-list">
  <li data-code="100101" title="[스페셜 드리머] 스페셜 위크"></li>
  <li data-code="100201" title="[다른 옷] 이름 다름"></li>
  <li data-code="999901" title="[없는 카드] 아무개"></li>
</dl>
<dl class="support-card-list">
  <li data-code="30001" data-type="1" title="[칭호] 서포트"></li>
  <li data-code="30002" data-type="2" title="[칭호] 빈 서포트"></li>
</dl>`;

const COMMON = ev('새해 다짐', choice('힘차게', '스피드+10'), choice('쉰다', '체력+20'));
const DETAIL: Record<string, unknown> = {
  100101: [
    COMMON,
    ev(
      '① 첫 이벤트',
      choice('A', '성공 시 :', '스태미나+5', '실패 시 :', '알 수 없는 | 문구'),
      choice(
        'B',
        '<a data-uma-skill-code="200352">코너 회복○</a> 힌트 LV+1',
        '<a data-uma-skill-code="200012">다른 이름</a> 힌트 LV+1',
      ),
    ),
  ],
  100201: [COMMON, null, 'x', { name: null }],
  999901: { error: true },
  30001: [
    ev(
      '서포트 이벤트',
      choice('(선택지 없음)', '<a data-uma-skill-code="999999">없는 스킬</a> 획득'),
    ),
  ],
  30002: [],
};
const HL = (s: string) => `<span class="highlight">${s}</span>`;
const SEARCH: Record<string, unknown> = {
  이: [
    null,
    { type: 'common', detail: [ev(`${HL('새')}해 다짐`, ...COMMON.content)] },
    { type: 'common', detail: 'x' },
    { type: 'common', detail: [ev('\uFFFD\uFFFD 다짐', ...COMMON.content)] },
    { type: 'other', detail: [ev('버림')] },
    {
      type: 'scard',
      code: 30001,
      eventname: '검색에만',
      detail: [ev(`검색${HL('에만')}`, choice('A', '파워+5'))],
    },
    { type: 'scard', code: 30001, eventname: '원문', detail: [ev('원문과 다름')] },
    { type: 'scard', code: 30001, detail: [ev('깨진 \uFFFD 글자')] },
    { type: 'scard', code: 'abc', detail: [ev('잘못된 코드')] },
    { type: 'chara', code: '100101', detail: [ev('① 첫 이벤트')] },
  ],
  다: [{ type: 'common', detail: [ev('새해 다짐', '두 번째는 무시')] }],
  의: { error: true },
};

function fakeCache() {
  const searched: string[] = [];
  const cache = {
    requests: 0,
    async listPage() {
      return entry(LIST);
    },
    async detail(_type: string, code: string) {
      cache.requests++;
      return entry(DETAIL[code]);
    },
    canSearch: () => true,
    async search(keyword: string) {
      searched.push(keyword);
      return entry(SEARCH[keyword] ?? []);
    },
  };
  return { cache: cache as unknown as InvenCache, searched };
}

const CATALOG = {
  cards: [
    { id: '100101', name: '스페셜 위크', title: '[스페셜 드리머]' },
    { id: '100201', name: '사일런스 스즈카', title: '[이노센트 사일런스]' },
    { id: '100301', name: null, title: null, dates: { krDate: '2026-01-01' } },
    { id: '100401', name: '미출시', title: '[t]', dates: { krDate: '2027-01-01' } },
  ],
  supports: [{ id: '30001', name: '서포트', title: '[칭호]' }],
  skills: [
    { id: '200352', name: '코너 회복○' },
    { id: '200012', name: '우회전○' },
  ],
};

describe('fetchInven', () => {
  it('상세·공통·검색 결과를 모으고 쓸 수 없는 응답은 버린다', async () => {
    const { cache, searched } = fakeCache();
    const logs: string[] = [];
    const raw = await fetchInven(cache, (m) => logs.push(m));
    expect(logs).toMatchInlineSnapshot(`
      [
        "목록: 육성마 3, 서포트 2",
        "umamusume 3/3",
        "supportCard 2/2",
        "공통 이벤트 1개(검색 23회), 이번 실행 요청 5건",
      ]
    `);
    expect(searched.at(-1)).toBe('새해 다짐'); // 캐릭터 둘 이상에 나온 이름은 검색어에 더한다
    expect(raw.umamusume.get('999901')!.events).toBeNull();
    expect(raw.umamusume.get('100201')!.events).toEqual([COMMON, { name: '', content: [] }]);
    expect([...raw.common]).toEqual([['새해 다짐', COMMON]]);
    expect(raw.searchOwners).toMatchInlineSnapshot(`
      {
        "supportCard": Map {
          "30001" => Map {
            "검색에만" => {
              "content": [
                "<div class="word">A</div><div class="reward"><div>파워+5</div></div>",
              ],
              "name": "검색에만",
            },
          },
        },
        "umamusume": Map {
          "100101" => Map {
            "① 첫 이벤트" => {
              "content": [],
              "name": "① 첫 이벤트",
            },
          },
        },
      }
    `);
    expect(raw.searches.filter((s) => s.commonHits)).toEqual([
      { keyword: '이', fetchedAt: AT, commonHits: 1 },
      { keyword: '다', fetchedAt: AT, commonHits: 1 },
    ]);
  });
});

describe('buildReport', () => {
  it('건수·파싱·ID 대조·일본어 연결을 정해진 문장으로 쓴다', async () => {
    const raw = await fetchInven(fakeCache().cache);
    const norm = normalizeInven(raw, CATALOG.skills, LEGACY_DATA, []);
    const report = buildReport(raw, norm, CATALOG, '2026-12-01');
    expect(report.summary).toMatchInlineSnapshot(
      `"inven 리포트: 육성마 3(누락 1) · 서포트 2(누락 1) · 공통 1개 / 파싱 90.9% (raw 1) / 카드 id 66.7%, 서포트 id 50.0%, 스킬 id 66.7% / jpRef 0.0%"`,
    );
    expect(report.markdown).toMatchSnapshot();
  });
});
