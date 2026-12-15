/**
 * 한국 서버 공지로 확정한 미래시 항목(FUT, DOM-08). 순수 함수(네트워크 없음).
 * 입력은 손으로 적는 sources/future/kr-notices.json: 공지(보도자료·공식 공지) 한 건마다
 * 확정된 수입원·픽업의 한국 날짜와, 시트·일본 공지에 없는 일정(주년 캠페인 등)을 적는다.
 * 공지에 없는 값(보상량·종료일)은 시트 값을 그대로 둔다. 추측으로 채우지 않는다.
 */
import { z } from 'zod';
import {
  FutureEvent,
  IsoDate,
  type FutureBanner,
  type FutureIncomeFile,
  type FutureBannersFile,
  type SourceRef,
} from '@uma/schema/data';

const Confirm = z
  .object({
    /** 시트 변환본의 항목 id */
    id: z.string(),
    krDate: IsoDate,
  })
  .strict();

export const KrNotice = z
  .object({
    /** 출처 이름(매체·공지 제목) */
    name: z.string(),
    url: z.string().url(),
    /** 게시일(KST) */
    publishedAt: IsoDate,
    checkedAt: IsoDate,
    /** 공지 원문 요지(근거). 짧게 */
    quote: z.string(),
    income: z.array(Confirm).default([]),
    banners: z
      .array(
        Confirm.extend({
          freePulls: z.number().int().min(0).optional(),
          note: z.string().optional(),
        }).strict(),
      )
      .default([]),
    /** 시트·일본 공지에 없는 한국 일정. sources는 이 공지로 채운다 */
    events: z.array(FutureEvent.omit({ sources: true })).default([]),
  })
  .strict();
export type KrNotice = z.infer<typeof KrNotice>;

export const KrNoticesFile = z
  .object({ schemaVersion: z.literal(1), notices: z.array(KrNotice) })
  .strict();
export type KrNoticesFile = z.infer<typeof KrNoticesFile>;

const sourceOf = (n: KrNotice): SourceRef => ({
  name: n.name,
  url: n.url,
  checkedAt: n.checkedAt,
});

const confirmDates = <T extends { dates: FutureBanner['dates'] }>(x: T, krDate: string): T => ({
  ...x,
  dates: { ...x.dates, krDate, krEstimated: null },
});

/**
 * 공지 반영. 없는 id를 가리키면 오류(시트를 다시 변환해 id가 바뀌었으면 공지 파일도 고친다).
 * 반환: 반영한 수입원·픽업, 덧붙일 일정.
 */
export function applyKrNotices(
  income: FutureIncomeFile,
  banners: FutureBannersFile,
  file: KrNoticesFile,
): { income: FutureIncomeFile; banners: FutureBannersFile; events: FutureEvent[] } {
  const items = new Map(income.items.map((i) => [i.id, i]));
  const bs = new Map(banners.items.map((b) => [b.id, b]));
  const events: FutureEvent[] = [];
  const missing: string[] = [];
  for (const n of file.notices) {
    const src = sourceOf(n);
    for (const c of n.income) {
      const it = items.get(c.id);
      if (!it) {
        missing.push(`income ${c.id}`);
        continue;
      }
      items.set(c.id, { ...confirmDates(it, c.krDate), sources: [...(it.sources ?? []), src] });
    }
    for (const c of n.banners) {
      const b = bs.get(c.id);
      if (!b) {
        missing.push(`banner ${c.id}`);
        continue;
      }
      bs.set(c.id, {
        ...confirmDates(b, c.krDate),
        ...(c.freePulls !== undefined ? { freePulls: c.freePulls } : {}),
        ...(c.note !== undefined ? { note: c.note } : {}),
        sources: [...b.sources, src],
      });
    }
    for (const e of n.events) {
      for (const id of e.incomeIds) if (!items.has(id)) missing.push(`event ${e.id} → ${id}`);
      events.push({ ...e, sources: [src] });
    }
  }
  if (missing.length)
    throw new Error(`kr-notices.json이 없는 항목을 가리킵니다: ${missing.join(', ')}`);
  const krSources = file.notices.map(sourceOf);
  return {
    income: {
      ...income,
      meta: { ...income.meta, sources: [...income.meta.sources, ...krSources] },
      items: income.items.map((i) => items.get(i.id)!),
    },
    banners: {
      ...banners,
      meta: { ...banners.meta, sources: [...banners.meta.sources, ...krSources] },
      items: banners.items.map((b) => bs.get(b.id)!),
    },
    events,
  };
}
