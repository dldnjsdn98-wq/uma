/**
 * 인벤 원본 수집: 목록 → 육성마·서포트 상세 → 공통 이벤트(검색 API).
 * 결과는 캐시 원문 그대로(정규화는 normalize.ts).
 */
import type { CacheEntry, InvenCache } from './client';
import { parseInvenList, type InvenList } from './list';
import { textOf } from './html';

export interface RawEvent {
  name: string;
  content: string[];
}

export interface InvenRaw {
  list: InvenList;
  listFetchedAt: string;
  umamusume: Map<string, { fetchedAt: string; events: RawEvent[] | null }>;
  supportCard: Map<string, { fetchedAt: string; events: RawEvent[] | null }>;
  /** 공통 이벤트(이벤트명 → 원문). 검색 결과 중 type=common만 */
  common: Map<string, RawEvent>;
  /**
   * 검색 결과에 나온 육성마(chara)·서포트(scard) 이벤트(code → 이벤트명 → 원문).
   * 상세 API에 빠진 이벤트를 찾아 보충하는 대조용(T01b 후속: 30257 '무인도발, 미래행')
   */
  searchOwners: {
    umamusume: Map<string, Map<string, RawEvent>>;
    supportCard: Map<string, Map<string, RawEvent>>;
  };
  searches: { keyword: string; fetchedAt: string; commonHits: number }[];
}

/**
 * 공통 이벤트 검색어: 검색 API는 이벤트명·선택지 부분 일치라, 자주 쓰는 음절로 훑으면 공통 이벤트 대부분이 걸린다.
 * 여기에 "여러 캐릭터 상세에 같은 이름으로 나오는 이벤트"를 이름 그대로 더해 빠짐을 막는다.
 */
const COMMON_SWEEP = [
  '이',
  '다',
  '의',
  '에',
  '는',
  '!',
  '스',
  '하',
  '기',
  '고',
  '지',
  '트',
  '레',
  '로',
  '나',
  '리',
  '를',
  '을',
  '가',
  '?',
  '…',
  '♪',
];

function asEvents(v: unknown): RawEvent[] | null {
  if (!Array.isArray(v)) return null;
  return v
    .filter((e): e is { name: unknown; content: unknown } => !!e && typeof e === 'object')
    .map((e) => ({
      name: String(e.name ?? ''),
      content: Array.isArray(e.content) ? e.content.map(String) : [],
    }));
}

const stripHighlight = (html: string): string =>
  html.replace(/<span class="highlight">([\s\S]*?)<\/span>/g, '$1');

/** 같은 이름 이벤트가 서로 다른 캐릭터(카드 code 앞 4자리) 둘 이상에 나오면 공통 후보 */
function commonCandidates(umamusume: Map<string, { events: RawEvent[] | null }>): string[] {
  const byName = new Map<string, Set<string>>();
  for (const [code, d] of umamusume) {
    for (const e of d.events ?? []) {
      const n = textOf(e.name);
      let s = byName.get(n);
      if (!s) byName.set(n, (s = new Set()));
      s.add(code.slice(0, 4));
    }
  }
  return [...byName]
    .filter(([, s]) => s.size >= 2)
    .map(([n]) => n)
    .sort();
}

/** 검색 결과 묶음 하나(응답 원문이라 필드를 믿지 않는다) */
interface SearchGroup {
  type?: unknown;
  code?: unknown;
  eventname?: unknown;
  detail?: unknown;
}

/**
 * 기호 검색어('?'·'!' 등)는 서버의 강조 처리가 한글 바이트를 깨뜨린다. 깨진 글자(U+FFFD)가 있는 사본은 버린다
 * (다른 검색어에서 온전한 것이 잡힌다).
 */
const isBroken = (ev: RawEvent): boolean => `${ev.name}${ev.content.join('')}`.includes('\uFFFD');

/** 카드 이벤트 묶음(type scard/chara, code = 카드 id): 대조용으로 모아 둔다 */
function collectOwnerEvents(group: SearchGroup, searchOwners: InvenRaw['searchOwners']): void {
  const code = String(group.code ?? '');
  if (!/^\d+$/.test(code)) return;
  const owners = group.type === 'scard' ? searchOwners.supportCard : searchOwners.umamusume;
  let byName = owners.get(code);
  if (!byName) owners.set(code, (byName = new Map()));
  for (const ev of asEvents(group.detail) ?? []) {
    if (isBroken(ev)) continue;
    const name = stripHighlight(ev.name);
    const content = ev.content.map(stripHighlight);
    // 이름이 원문 이벤트명(eventname)과 다른 것도 깨진 사본이다
    if (typeof group.eventname === 'string' && textOf(name) !== textOf(group.eventname)) continue;
    if (!byName.has(textOf(name))) byName.set(textOf(name), { name, content });
  }
}

/** 공통 이벤트 묶음. 반환: 묶음에 든 온전한 이벤트 수(이미 있던 것 포함) */
function collectCommonEvents(group: SearchGroup, common: Map<string, RawEvent>): number {
  const events = (asEvents(group.detail) ?? []).filter((ev) => !isBroken(ev));
  for (const ev of events) {
    // 키는 강조(<span class="highlight">)를 걷어 낸 이름, 값은 원문(디코드는 정규화에서 한 번만)
    const name = stripHighlight(ev.name);
    const key = textOf(name);
    if (!common.has(key)) common.set(key, { name, content: ev.content.map(stripHighlight) });
  }
  return events.length;
}

async function fetchDetails(
  cache: InvenCache,
  type: 'umamusume' | 'supportCard',
  items: { code: string }[],
  log: (m: string) => void,
): Promise<InvenRaw['umamusume']> {
  const out = new Map<string, { fetchedAt: string; events: RawEvent[] | null }>();
  let i = 0;
  for (const { code } of items) {
    const before = cache.requests;
    const e: CacheEntry<unknown> = await cache.detail(type, code);
    out.set(code, { fetchedAt: e.fetchedAt, events: asEvents(e.response) });
    i++;
    if (cache.requests !== before && (i % 25 === 0 || i === items.length))
      log(`${type} ${i}/${items.length}`);
  }
  return out;
}

async function fetchSearches(
  cache: InvenCache,
  keywords: string[],
): Promise<Pick<InvenRaw, 'common' | 'searchOwners' | 'searches'>> {
  const common = new Map<string, RawEvent>();
  const searchOwners: InvenRaw['searchOwners'] = { umamusume: new Map(), supportCard: new Map() };
  const searches: InvenRaw['searches'] = [];
  for (const keyword of keywords) {
    const e = await cache.search(keyword);
    let hits = 0;
    const groups: (SearchGroup | null)[] = Array.isArray(e.response) ? e.response : [];
    for (const group of groups) {
      if (!group || !Array.isArray(group.detail)) continue;
      if (group.type === 'scard' || group.type === 'chara') collectOwnerEvents(group, searchOwners);
      else if (group.type === 'common') hits += collectCommonEvents(group, common);
    }
    searches.push({ keyword, fetchedAt: e.fetchedAt, commonHits: hits });
  }
  return { common, searchOwners, searches };
}

export async function fetchInven(
  cache: InvenCache,
  log: (m: string) => void = () => {},
): Promise<InvenRaw> {
  const listEntry = await cache.listPage();
  const list = parseInvenList(listEntry.response);
  log(`목록: 육성마 ${list.umamusume.length}, 서포트 ${list.supportCard.length}`);

  const umamusume = await fetchDetails(cache, 'umamusume', list.umamusume, log);
  const supportCard = await fetchDetails(cache, 'supportCard', list.supportCard, log);
  // 새 주인을 더하면 검색어 후보가 늘 수 있다. 오프라인에서는 받아 둔 검색만 쓴다
  const keywords = [...new Set([...COMMON_SWEEP, ...commonCandidates(umamusume)])].filter((k) =>
    cache.canSearch(k),
  );
  const found = await fetchSearches(cache, keywords);
  log(
    `공통 이벤트 ${found.common.size}개(검색 ${keywords.length}회), 이번 실행 요청 ${cache.requests}건`,
  );
  return { list, listFetchedAt: listEntry.fetchedAt, umamusume, supportCard, ...found };
}

/** 고른 주인의 상세만 받는다(공통 이벤트 검색 없음) */
export async function fetchOwners(
  cache: InvenCache,
  list: InvenList,
  listFetchedAt: string,
  log: (m: string) => void = () => {},
): Promise<InvenRaw> {
  return {
    list,
    listFetchedAt,
    umamusume: await fetchDetails(cache, 'umamusume', list.umamusume, log),
    supportCard: await fetchDetails(cache, 'supportCard', list.supportCard, log),
    common: new Map(),
    searchOwners: { umamusume: new Map(), supportCard: new Map() },
    searches: [],
  };
}

/**
 * 상세 API 이벤트에 검색 결과에만 있는 이벤트를 뒤에 붙인다(이름 기준, 순수 함수).
 * 반환: 합친 목록과 보충한 이벤트 이름
 */
export function mergeSearchEvents(
  detail: readonly RawEvent[],
  search: ReadonlyMap<string, RawEvent> | undefined,
): { events: RawEvent[]; added: string[] } {
  if (!search?.size) return { events: [...detail], added: [] };
  const have = new Set(detail.map((e) => textOf(stripHighlight(e.name))));
  const extra = [...search.entries()].filter(([name]) => !have.has(name));
  return { events: [...detail, ...extra.map(([, e]) => e)], added: extra.map(([n]) => n) };
}
