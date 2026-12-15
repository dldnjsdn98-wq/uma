/**
 * 일본 공식 공지 수집(FUT-03b). 빌드 시점에만 실행한다(앱은 외부 사이트를 읽지 않음).
 *
 *   pnpm --filter @uma/build-data collect -- future-news [--out <폴더>] [--months 6]
 *
 * - 공식 사이트가 쓰는 공지 API(목록 pr_info_index, 본문 pr_info_detail)를 1초 간격으로 읽는다.
 * - 응답은 캐시 폴더(기본 tools/build-data/.cache/future-news, 커밋 안 함)에 저장해 다시 받지 않는다.
 * - 이벤트·픽업·캠페인으로 분류되는 게임 공지만 본문을 받고, 본문은 태그를 걷어 낸 텍스트 앞부분만 남긴다.
 * - 결과: <out>/news-notices.json (기본 tools/build-data/sources/future). 사람이 확인한 뒤 커밋한다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { SOURCES, TOOL_ROOT } from '../paths';
import { cmpStr, stringify } from '../util';
import { politeJson } from '../collect/http';
import { classifyNotice, htmlToText, type NewsNotice } from './news';

const API = 'https://umamusume.jp/api/ajax';
const PER_PAGE = 20;
/** 본문은 기간·코스·대상 카드를 읽을 만큼만 저장 */
const TEXT_LIMIT = 1600;

interface IndexItem {
  announce_id: number;
  title: string;
  post_at: string;
  announce_label: number;
}
interface DetailResponse {
  detail: {
    announce_id: string;
    title: string;
    message: string;
    from_date: string | null;
    to_date: string | null;
    post_at: string;
    announce_label: string;
  };
}

async function cached<T>(cacheDir: string, key: string, url: string, refresh: boolean): Promise<T> {
  const file = path.join(cacheDir, `${key}.json`);
  if (!refresh && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  const data = await politeJson(url, 1000);
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data));
  return data as T;
}

const jstNow = (): string => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
const monthsBefore = (date: string, months: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - months);
  return d.toISOString().slice(0, 10);
};

export async function collectFutureNews(opts: {
  out?: string;
  months?: number;
  cache?: string;
}): Promise<void> {
  const out = opts.out ?? path.join(SOURCES, 'future');
  const cacheDir = opts.cache ?? path.join(TOOL_ROOT, '.cache/future-news');
  const today = jstNow();
  const since = monthsBefore(today, opts.months ?? 6);
  const list: IndexItem[] = [];
  // 목록은 최신 페이지가 바뀌므로 매번 다시 받는다(캐시는 덮어씀)
  for (let page = 1; page < 200; page++) {
    const res = await cached<{ information_list: IndexItem[]; total_page_count: number }>(
      cacheDir,
      `index-${today}-${page}`,
      `${API}/pr_info_index?format=json&announce_label=0&per_page=${PER_PAGE}&page=${page}`,
      false,
    );
    list.push(...res.information_list);
    const oldest = res.information_list.at(-1)?.post_at.slice(0, 10) ?? '';
    if (page >= res.total_page_count || oldest < since) break;
  }
  const targets = list.filter(
    (n) =>
      n.post_at.slice(0, 10) >= since &&
      classifyNotice({ title: n.title, label: n.announce_label }) !== null,
  );
  console.log(
    `future-news: 목록 ${list.length}건 중 ${since} 이후 이벤트·픽업 공지 ${targets.length}건 본문 수집`,
  );
  const notices: NewsNotice[] = [];
  for (const t of targets) {
    const res = await cached<DetailResponse>(
      cacheDir,
      `detail-${t.announce_id}`,
      `${API}/pr_info_detail?format=json&announce_id=${t.announce_id}`,
      false,
    );
    const d = res.detail;
    notices.push({
      id: Number(d.announce_id),
      title: d.title,
      postAt: d.post_at,
      fromAt: d.from_date || null,
      toAt: d.to_date || null,
      label: Number(d.announce_label),
      text: htmlToText(d.message).slice(0, TEXT_LIMIT),
    });
  }
  notices.sort((a, b) => cmpStr(a.postAt, b.postAt) || a.id - b.id);
  fs.mkdirSync(out, { recursive: true });
  const file = path.join(out, 'news-notices.json');
  fs.writeFileSync(
    file,
    stringify(
      {
        schemaVersion: 1,
        meta: {
          sources: [
            {
              name: '우마무스메 일본 공식 공지(umamusume.jp/news)',
              url: 'https://umamusume.jp/news/',
              checkedAt: today,
            },
          ],
          notes: [
            `${since} ~ ${today} 게시 공지 중 이벤트·픽업·캠페인. 본문은 텍스트 앞 ${TEXT_LIMIT}자만 저장.`,
          ],
        },
        items: notices,
      },
      true,
    ),
  );
  console.log(`future-news: ${notices.length}건 → ${path.relative(process.cwd(), file)}`);
}
