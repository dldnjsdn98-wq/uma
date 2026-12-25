/**
 * 인벤 "이벤트 선택지 검색기" 수집 클라이언트(네트워크 + 원본 캐시).
 *
 * 수집 매너
 * - 동시 요청 1개(순차 await), 요청 사이 1.1초 이상 지연, 실패 시 지수 대기 후 최대 3회.
 * - 캐시 우선: 캐시에 있으면 요청하지 않는다. `refreshAll`이면 캐시가 있어도 다시 받는다.
 * - User-Agent는 일반 문자열, 요청에 개인정보·쿠키를 넣지 않는다.
 *
 * 캐시(`tools/build-data/cache/inven/`, gitignore)는 응답 원문과 받은 시각만 담는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { TOOL_ROOT } from '../../paths';
import { writeFile } from '../../util';

export const INVEN_PAGE = 'https://uma.inven.co.kr/dataninfo/deckbuilder/';
const INVEN_DETAIL = 'https://uma.inven.co.kr/dataninfo/deckbuilder/detail.ajax.php';
const INVEN_SEARCH = 'https://uma.inven.co.kr/dataninfo/deckbuilder/search.ajax.php';
export const DEFAULT_CACHE = path.join(TOOL_ROOT, 'cache/inven');

const UA = 'Mozilla/5.0 (compatible; uma-build-data)';
const MIN_INTERVAL_MS = 1100;

export type DetailType = 'umamusume' | 'supportCard';

export interface CacheEntry<T> {
  /** 받은 시각(ISO). 산출물에는 KST 날짜(확인일)로만 쓴다 */
  fetchedAt: string;
  request: Record<string, string>;
  response: T;
}

export interface InvenCacheOptions {
  dir?: string;
  /** false면 네트워크를 쓰지 않는다(캐시 없으면 오류) */
  online?: boolean;
  refreshAll?: boolean;
  log?: (msg: string) => void;
}

export class InvenCache {
  readonly dir: string;
  private readonly online: boolean;
  private readonly refreshAll: boolean;
  private readonly log: (msg: string) => void;
  private last = 0;
  /** 이번 실행에서 실제로 보낸 요청 수 */
  requests = 0;

  constructor(opts: InvenCacheOptions = {}) {
    this.dir = opts.dir ?? DEFAULT_CACHE;
    this.online = opts.online ?? true;
    this.refreshAll = opts.refreshAll ?? false;
    this.log = opts.log ?? (() => {});
  }

  listPage(): Promise<CacheEntry<string>> {
    return this.cached('list.json', this.refreshAll, { url: INVEN_PAGE }, async () => {
      const res = await this.send(INVEN_PAGE, { method: 'GET' });
      return res.text();
    });
  }

  detail(type: DetailType, code: string): Promise<CacheEntry<unknown>> {
    if (!/^\d+$/.test(code)) throw new Error(`잘못된 code: ${code}`);
    const body = new URLSearchParams({ type, code });
    return this.cached(
      `detail/${type}/${code}.json`,
      this.refreshAll,
      { type, code },
      async () => {
        const res = await this.send(INVEN_DETAIL, { method: 'POST', body });
        return res.json();
      },
      Array.isArray,
    );
  }

  private searchFile(keyword: string): string {
    const key = createHash('sha256').update(keyword).digest('hex').slice(0, 16);
    return `search/${key}.json`;
  }

  /** 네트워크를 쓰거나 받아 둔 검색이면 true */
  canSearch(keyword: string): boolean {
    return this.online || fs.existsSync(path.join(this.dir, this.searchFile(keyword)));
  }

  search(keyword: string): Promise<CacheEntry<unknown>> {
    const body = new URLSearchParams({ keyword });
    return this.cached(
      this.searchFile(keyword),
      this.refreshAll,
      { keyword },
      async () => {
        const res = await this.send(INVEN_SEARCH, { method: 'POST', body });
        return res.json();
      },
      Array.isArray,
    );
  }

  /** `valid`를 통과하지 못한 응답(오류 객체·null 등)은 캐시에 쓰지 않는다 → 다음 실행에서 다시 받는다 */
  private async cached<T>(
    rel: string,
    force: boolean,
    request: Record<string, string>,
    get: () => Promise<T>,
    valid: (v: unknown) => boolean = () => true,
  ): Promise<CacheEntry<T>> {
    const file = path.join(this.dir, rel);
    if (!force && fs.existsSync(file))
      return JSON.parse(fs.readFileSync(file, 'utf8')) as CacheEntry<T>;
    if (!this.online)
      throw new Error(`캐시 없음(오프라인): ${rel} — 네트워크 수집을 먼저 실행하세요`);
    const response = await get();
    const entry: CacheEntry<T> = { fetchedAt: new Date().toISOString(), request, response };
    if (valid(response)) writeFile(file, JSON.stringify(entry));
    else this.log(`형식이 다른 응답(캐시하지 않음): ${rel}`);
    return entry;
  }

  private async send(
    url: string,
    init: { method: 'GET' | 'POST'; body?: URLSearchParams },
  ): Promise<Response> {
    const headers: Record<string, string> = { 'user-agent': UA, referer: INVEN_PAGE };
    if (init.method === 'POST') {
      headers['x-requested-with'] = 'XMLHttpRequest';
      headers['content-type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
      headers.accept = 'application/json, text/javascript, */*; q=0.01';
    }
    for (let attempt = 1; ; attempt++) {
      const wait = this.last + MIN_INTERVAL_MS - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      this.last = Date.now();
      this.requests++;
      try {
        const res = await fetch(url, { method: init.method, headers, body: init.body?.toString() });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res;
      } catch (e) {
        if (attempt >= 3)
          throw new Error(`${url} ${init.body ?? ''}: ${(e as Error).message}`, { cause: e });
        this.log(`재시도 ${attempt}: ${(e as Error).message}`);
        await new Promise((r) => setTimeout(r, 3000 * 2 ** (attempt - 1)));
      }
    }
  }
}
