/**
 * 미래시 데이터(FUT, T14): sources/future → generated/future/{income,banners,events,gacha-rules}.json
 * - income·banners: 시트 변환본(collect future-sheet)을 검증만 하고 그대로 낸다.
 * - events: 일본 공식 공지(collect future-news) + 수입원 중 이벤트성 항목을 하나의 타임라인으로 합친다.
 *   일본 날짜만 있는 항목은 격차 모델(kr-jp-offset)로 krEstimated를 붙인다(DOM-08).
 * - banners: 시트 마지막 픽업 이후의 일본 픽업 공지는 예상 픽업으로 덧붙인다.
 * - 한국 공지(sources/future/kr-notices.json): 확정된 수입원·픽업의 krDate와 한국 일정을 먼저 반영한다.
 */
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
import { mapCards, noticesToEvents, type CardName, type NewsNotice } from '../future/news';
import { applyKrNotices, type KrNoticesFile } from '../future/kr-notices';
import { cmpStr } from '../util';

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
  const kr = input.kr
    ? applyKrNotices(input.income, input.banners, input.kr)
    : { income: input.income, banners: input.banners, events: [] };
  const src: FutureSources = { ...input, income: kr.income, banners: kr.banners };
  const checkedAt =
    src.news?.meta.sources[0]?.checkedAt ?? src.income.meta.sources[0]?.checkedAt ?? '2026-12-10';
  const withKr = (e: FutureEvent): FutureEvent =>
    e.dates.krDate || e.dates.krEstimated || !e.dates.jpDate
      ? e
      : { ...e, dates: { ...e.dates, krEstimated: estimate(e.dates.jpDate) } };

  // ① 일본 공지
  const news = src.news ? noticesToEvents(src.news.items, { checkedAt, cards }).map(withKr) : [];
  // ② 수입원에서 이벤트(시트 한섭 날짜 = 카테고리별 격차)
  const fromIncome: FutureEvent[] = [];
  for (const it of src.income.items) {
    const kind = EVENT_OF[it.category];
    if (!kind) continue;
    fromIncome.push({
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
          checkedAt: src.income.meta.sources[0]?.checkedAt,
        },
      ],
    });
  }
  // 같은 일본 날짜(±3일)·같은 종류면 공지 항목에 수입원 id를 붙이고 수입원 쪽은 뺀다
  const merged: FutureEvent[] = [...news, ...kr.events];
  for (const inc of fromIncome) {
    const jp = inc.dates.jpDate;
    const hit = jp
      ? merged.find(
          (n) =>
            n.id.startsWith('jp-') &&
            n.kind === inc.kind &&
            n.dates.jpDate &&
            Math.abs(day(n.dates.jpDate) - day(jp)) <= 3,
        )
      : undefined;
    if (hit) {
      hit.incomeIds.push(...inc.incomeIds);
      // 시트의 한섭 날짜가 카테고리 격차를 반영하므로 공지 항목도 그 날짜를 쓴다
      hit.dates = inc.dates;
    } else merged.push(inc);
  }
  const krOf = (e: FutureEvent) => e.dates.krDate ?? e.dates.krEstimated ?? '';
  merged.sort((a, b) => cmpStr(krOf(a), krOf(b)) || cmpStr(a.id, b.id));

  // ③ 시트 이후 픽업: 일본 픽업 공지(대상 카드가 매핑된 것)
  const lastSheet = src.banners.items.reduce((m, b) => (krStart(b) > m ? krStart(b) : m), '');
  const extra: FutureBanner[] = [];
  for (const n of src.news?.items ?? []) {
    const ev = news.find((e) => e.id === `jp-${n.id}` && e.kind === 'gacha');
    if (!ev || !ev.dates.krEstimated || ev.dates.krEstimated <= lastSheet) continue;
    // 본문 앞쪽 3장(픽업 대상). 뒤쪽은 보너스·관련 카드 목록인 경우가 많다
    const mapped = mapCards(n.text, cards).slice(0, 3);
    const cardIds = mapped.filter((c) => c.kind === 'card').map((c) => c.id);
    const supportIds = mapped.filter((c) => c.kind === 'support').map((c) => c.id);
    if (!cardIds.length && !supportIds.length) continue;
    extra.push({
      // 일본 공지 id 기반(추정일을 넣지 않는다)
      id: `b-${ev.id}`,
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
  const banners: FutureBannersFile = {
    ...src.banners,
    meta: src.news
      ? { ...src.banners.meta, sources: [...src.banners.meta.sources, ...src.news.meta.sources] }
      : src.banners.meta,
    items: [...src.banners.items, ...extra].sort(
      (a, b) => cmpStr(krStart(a), krStart(b)) || cmpStr(a.id, b.id),
    ),
  };
  const events: FutureEventsFile = {
    schemaVersion: 1,
    meta: {
      sources: [...(src.news?.meta.sources ?? []), ...src.income.meta.sources],
      notes: [
        '일본 공지 항목의 한국 날짜는 격차 모델 예상(krEstimated). 시트 수입원과 같은 이벤트면 시트의 한섭 날짜를 쓴다.',
        ...(src.news?.meta.notes ?? []),
      ],
    },
    items: merged,
  };
  return { income: src.income, banners, events, gachaRules: src.gachaRules };
}

function krStart(b: FutureBanner): string {
  return b.dates.krDate ?? b.dates.krEstimated ?? '';
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
}

/** 고정 별칭 표(sources/future/id-aliases.json): 새 id → 옛 id 목록 */
export interface FutureIdAliases {
  banners: Record<string, string[]>;
  income: Record<string, string[]>;
}

/**
 * 별칭 표의 옛 id를 prevIds로 붙인다. 옛 id가 지금 쓰는 id와 겹치면 실패(계획이 엉뚱한 픽업으로 옮겨진다).
 * 표에는 있는데 산출물에 없는 새 id(시트에서 빠진 항목)는 경고만 한다.
 */
export function attachPrevIds<T extends { id: string; prevIds?: string[] }>(
  items: T[],
  aliases: Record<string, string[]>,
  label: string,
  warnings: string[],
): T[] {
  const live = new Set(items.map((i) => i.id));
  if (live.size !== items.length) throw new Error(`${label}: id 중복`);
  const missing: string[] = [];
  for (const [id, prev] of Object.entries(aliases)) {
    for (const p of prev)
      if (live.has(p) && p !== id) throw new Error(`${label}: 옛 id ${p}가 지금 id와 겹침`);
    if (!live.has(id)) missing.push(id);
  }
  if (missing.length)
    warnings.push(
      `${label}: 별칭 표에 있지만 산출물에 없는 id ${missing.length}건: ${missing.join(', ')}`,
    );
  return items.map((i) => (aliases[i.id]?.length ? { ...i, prevIds: [...aliases[i.id]!] } : i));
}
