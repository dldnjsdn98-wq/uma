/**
 * 미래시 데이터(FUT, T14): sources/future → generated/future/{income,banners,events,gacha-rules}.json
 * - income·banners: 시트 변환본(collect future-sheet)을 검증만 하고 그대로 낸다.
 * - events: 일본 공식 공지(collect future-news) + 수입원 중 이벤트성 항목을 하나의 타임라인으로 합친다.
 *   일본 날짜만 있는 항목은 격차 모델(kr-jp-offset)로 krEstimated를 붙인다(DOM-08).
 * - banners: 시트 마지막 픽업 이후의 일본 픽업 공지는 예상 픽업으로 덧붙인다.
 * - 한국 공지(sources/future/kr-notices.json): 확정된 수입원·픽업의 krDate와 한국 일정을 먼저 반영한다.
 */
import crypto from 'node:crypto';
import type {
  Card,
  FutureBanner,
  FutureBannersFile,
  FutureEvent,
  FutureEventKind,
  FutureEventsFile,
  FutureIncomeFile,
  GachaRulesFile,
  IncomeCategory,
  KrJpOffsetModel,
  Support,
} from '@uma/schema/data';
import { makeKrEstimator } from '@uma/data/server-date';
import { isRace, mapCards, noticesToEvents, type CardName, type NewsNotice } from '../future/news';
import { applyKrNotices, type KrNoticesFile } from '../future/kr-notices';
import { alignRaceDates, findRace, fixRound, type ScheduledRace } from './race-schedule';

/** 수입원 카테고리 → 이벤트 종류(이벤트 미래시에 함께 보이는 것) */
const EVENT_OF: Partial<Record<IncomeCategory, FutureEventKind>> = {
  'champions-meeting': 'champions-meeting',
  'league-of-heroes': 'league-of-heroes',
  'legend-race': 'legend-race',
  'monthly-match': 'monthly-match',
  event: 'story-event',
  'racing-carnival': 'racing-carnival',
  'strongest-team': 'strongest-team',
  'takion-research': 'takion-research',
  'trainer-exam': 'trainer-exam',
  'masters-challenge': 'masters-challenge',
};

export interface FutureSources {
  income: FutureIncomeFile;
  banners: FutureBannersFile;
  gachaRules: GachaRulesFile;
  news: { meta: FutureEventsFile['meta']; items: NewsNotice[] } | null;
  /** 한국 공지로 확정한 항목(없으면 시트·격차 모델만) */
  kr?: KrNoticesFile | null;
  /** 대회 시작일(목표의 대회 목록과 같은 날짜). 시트·공지 날짜보다 우선한다 */
  races: readonly ScheduledRace[];
}

const day = (d: string): number => Date.parse(d) / 86_400_000;

export function cardNames(cards: readonly Card[], supports: readonly Support[]): CardName[] {
  const label = (title: string | null, name: string) => (title ? `${title} ${name}` : name);
  return [
    ...cards
      .filter((c) => c.titleJa && c.nameJa)
      .map((c) => ({
        id: c.id,
        kind: 'card' as const,
        ja: `${c.titleJa}${c.nameJa}`,
        ko: label(c.title, c.name ?? c.nameJa!),
      })),
    ...supports
      .filter((s) => s.titleJa && s.nameJa)
      .map((s) => ({
        id: s.id,
        kind: 'support' as const,
        ja: `${s.titleJa}${s.nameJa}`,
        ko: label(s.title, s.name ?? s.nameJa!),
      })),
  ];
}

/** 수입원 가운데 이벤트성 항목 → 일정 항목(시트 한섭 날짜 = 카테고리별 격차. 대회는 보상일이라 alignRaceDates로 바로잡는다) */
function incomeEvents(income: FutureIncomeFile): FutureEvent[] {
  return income.items.flatMap((it) => {
    const kind = EVENT_OF[it.category];
    if (!kind) return [];
    return [
      {
        id: `inc-${it.id}`,
        kind,
        name: it.name,
        nameJa: null,
        dates: it.dates,
        durationDays: null,
        summary: null,
        course: null,
        incomeIds: [it.id],
        sources: it.sources ?? [
          {
            name: '사용자 시트 「말딸 미래시 계산기」',
            checkedAt: income.meta.sources[0]?.checkedAt,
          },
        ],
      },
    ];
  });
}

/** 같은 이벤트인가. 대회는 수입원 날짜가 보상일이라 시작일부터 9일 안이면 같은 대회로 본다 */
function isSameEvent(news: FutureEvent, inc: FutureEvent, jp: string): boolean {
  if (!news.id.startsWith('jp-') || news.kind !== inc.kind || !news.dates.jpDate) return false;
  const gap = day(jp) - day(news.dates.jpDate);
  return isRace(inc.kind) ? gap >= 0 && gap <= 9 : Math.abs(gap) <= 3;
}

/**
 * 한국 공지 일정(krEvents)이 이미 가리키는 수입원은 그 일정으로 갈음한다(공지의 날짜·기간이 정확하다).
 * 같은 일본 날짜(±3일)·같은 종류면 공지 항목에 수입원 id를 붙이고(넘겨받은 항목을 고친다) 수입원 쪽은 뺀다.
 * 결과는 한국 날짜순.
 */
function mergeEvents(
  news: readonly FutureEvent[],
  krEvents: readonly FutureEvent[],
  fromIncome: readonly FutureEvent[],
): FutureEvent[] {
  const merged = [...news, ...krEvents];
  const claimed = new Set(krEvents.flatMap((e) => e.incomeIds));
  for (const inc of fromIncome) {
    if (inc.incomeIds.every((id) => claimed.has(id))) continue;
    const jp = inc.dates.jpDate;
    const hit = jp ? merged.find((n) => isSameEvent(n, inc, jp)) : undefined;
    if (hit) {
      hit.incomeIds.push(...inc.incomeIds);
      // 시트의 한섭 날짜가 카테고리 격차를 반영하므로 공지 항목도 그 날짜를 쓴다(대회는 공지의 시작일이 맞다)
      if (!isRace(inc.kind)) hit.dates = inc.dates;
    } else merged.push(inc);
  }
  return merged.sort(byKrStart);
}

/** 시트 마지막 픽업 이후의 일본 픽업 공지(대상 카드가 매핑된 것) → 예상 픽업 */
function bannersFromNews(
  notices: readonly NewsNotice[],
  events: readonly FutureEvent[],
  sheetBanners: readonly FutureBanner[],
  cards: CardName[],
): FutureBanner[] {
  const lastSheet = sheetBanners.reduce((m, b) => (krStart(b) > m ? krStart(b) : m), '');
  const out: FutureBanner[] = [];
  for (const n of notices) {
    const ev = events.find((e) => e.id === `jp-${n.id}` && e.kind === 'gacha');
    if (!ev || !ev.dates.krEstimated || ev.dates.krEstimated <= lastSheet) continue;
    // 본문 앞쪽 3장(픽업 대상). 뒤쪽은 보너스·관련 카드 목록인 경우가 많다
    const mapped = mapCards(n.text, cards).slice(0, 3);
    const cardIds = mapped.filter((c) => c.kind === 'card').map((c) => c.id);
    const supportIds = mapped.filter((c) => c.kind === 'support').map((c) => c.id);
    if (!cardIds.length && !supportIds.length) continue;
    out.push({
      // 날짜 없는 id(격차 모델이 바뀌어 예상일이 움직여도 같은 픽업). 공지 id에서 만든다
      id: `b-${crypto.createHash('sha1').update(ev.id).digest('hex').slice(0, 6)}`,
      name: mapped.map((c) => c.ko).join(', '),
      kind: cardIds.length && supportIds.length ? 'both' : supportIds.length ? 'support' : 'chara',
      dates: ev.dates,
      endKr: ev.durationDays !== null ? addDays(ev.dates.krEstimated, ev.durationDays) : null,
      freePulls: 0,
      select: /セレクト/.test(ev.nameJa ?? ''),
      targets: { cards: cardIds, supports: supportIds },
      targetNames: [],
      note: null,
      sources: ev.sources,
    });
  }
  return out;
}

export function buildFuture(
  input: FutureSources,
  model: KrJpOffsetModel,
  cards: CardName[],
): {
  income: FutureIncomeFile;
  banners: FutureBannersFile;
  events: FutureEventsFile;
  gachaRules: GachaRulesFile;
} {
  const estimate = makeKrEstimator(model);
  const {
    income: rawIncome,
    banners,
    events,
  } = input.kr
    ? applyKrNotices(input.income, input.banners, input.kr)
    : { income: input.income, banners: input.banners, events: [] };
  // 대회 이름의 회차만 바로잡는다. 날짜(보상일)와 id는 그대로
  const income: FutureIncomeFile = {
    ...rawIncome,
    items: rawIncome.items.map((i) => ({
      ...i,
      name: fixRound(i.name, findRace(i.category, i.dates.jpDate, input.races)),
    })),
  };
  const news = input.news;
  const checkedAt =
    news?.meta.sources[0]?.checkedAt ?? income.meta.sources[0]?.checkedAt ?? '2026-12-10';
  const withKr = (e: FutureEvent): FutureEvent =>
    e.dates.krDate || e.dates.krEstimated || !e.dates.jpDate
      ? e
      : { ...e, dates: { ...e.dates, krEstimated: estimate(e.dates.jpDate) } };

  const align = (e: FutureEvent): FutureEvent => alignRaceDates(e, input.races);
  const newsEvents = news
    ? noticesToEvents(news.items, { checkedAt, cards, races: input.races }).map(withKr).map(align)
    : [];
  // 합치면서 날짜가 시트 날짜로 바뀔 수 있어 픽업은 합친 결과로 만든다
  const merged = mergeEvents(newsEvents, events, incomeEvents(income).map(align));
  const extra = bannersFromNews(news?.items ?? [], merged, banners.items, cards);
  return {
    income,
    banners: {
      ...banners,
      meta: news
        ? { ...banners.meta, sources: [...banners.meta.sources, ...news.meta.sources] }
        : banners.meta,
      items: [...banners.items, ...extra].sort(byKrStart),
    },
    events: {
      schemaVersion: 1,
      meta: {
        sources: [...(news?.meta.sources ?? []), ...income.meta.sources],
        notes: [
          '일본 공지 항목의 한국 날짜는 격차 모델 예상(krEstimated). 시트 수입원과 같은 이벤트면 시트의 한섭 날짜를 쓴다.',
          '챔피언스 미팅·리그 오브 히어로스는 시작일이다: competitions.json → GameTora 한국 일정 → 격차 모델 순(sources/race-events.json). 수입원의 대회 날짜는 보상을 받는 날이라 다르다.',
          ...(news?.meta.notes ?? []),
        ],
      },
      items: merged,
    },
    gachaRules: input.gachaRules,
  };
}

const krStart = (x: Pick<FutureBanner | FutureEvent, 'dates'>): string =>
  x.dates.krDate ?? x.dates.krEstimated ?? '';

const byKrStart = (a: FutureBanner | FutureEvent, b: FutureBanner | FutureEvent): number =>
  krStart(a).localeCompare(krStart(b)) || a.id.localeCompare(b.id);

function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
}
