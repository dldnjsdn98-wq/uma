import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FutureBannersFile, FutureEventsFile, FutureIncomeFile } from '@uma/schema/data';
import { readJson } from '../src/util';
import { applyKrNotices, KrNoticesFile } from '../src/future/kr-notices';

const SRC = path.join(__dirname, '../sources/future');
const income = readJson(path.join(SRC, 'income.json')) as FutureIncomeFile;
const banners = readJson(path.join(SRC, 'banners.json')) as FutureBannersFile;
const notices = KrNoticesFile.parse(readJson(path.join(SRC, 'kr-notices.json')));

describe('한국 공지 확정(kr-notices.json)', () => {
  const out = applyKrNotices(income, banners, notices);
  const item = (id: string) => out.income.items.find((i) => i.id === id)!;

  it('4.5주년 2탄(2026-12-13): 기념 쥬얼·로그인 보너스 10일·픽업이 확정일로 바뀐다', () => {
    expect(item('scenario-login-2025-08-24-94ca60').dates).toMatchObject({
      krDate: '2026-12-13',
      krEstimated: null,
    });
    const logins = out.income.items.filter((i) =>
      i.name.startsWith('「4.5th Anniversary 캠페인 제2탄」 - 로그인 보너스'),
    );
    expect(logins.map((i) => i.dates.krDate)).toEqual([
      '2026-12-13',
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
    ]);
    // 공지 금액과 시트 금액이 같다(쥬얼 3,000 + 매일 300 × 10)
    expect(item('scenario-login-2025-08-24-94ca60').reward).toEqual({
      kind: 'fixed',
      value: { jewels: 3000, charTickets: 0, supportTickets: 0, shards: 0 },
    });
    const b = out.banners.items.find((x) => x.id === 'b-40c7c1')!;
    expect(b.dates).toMatchObject({ krDate: '2026-12-13', krEstimated: null });
    expect(b.freePulls).toBe(100);
    expect(b.sources.at(-1)!.url).toMatch(/inven\.co\.kr/);
  });

  it('12월 스케줄로 픽업·이벤트·미션·기념 상점 날짜를 확정한다', () => {
    const banner = (id: string) => out.banners.items.find((x) => x.id === id)!;
    expect(banner('b-8d2240')).toMatchObject({
      dates: { krDate: '2026-12-18' },
      endKr: '2026-12-29',
    });
    expect(banner('b-a473b8')).toMatchObject({
      dates: { krDate: '2026-12-29' },
      endKr: '2027-01-08',
    });
    expect(item('g1-mission-2025-12-22-94b241').dates.krDate).toBe('2026-12-22');
    expect(item('scenario-login-2025-08-24-a28dbd').dates.krDate).toBe('2026-12-13');
    expect(item('scenario-login-2025-09-09-5921fa').dates.krDate).toBe('2026-12-29');
  });

  it('공지에 없는 항목(패키지, 레전드 레이스 보상일)은 시트 예상 그대로 둔다', () => {
    expect(item('legend-race-2025-09-09-9b579f').dates.krDate).toBeNull();
    expect(item('package-select-2025-08-24-37ded0').dates.krDate).toBeNull();
  });

  it('주년 캠페인 일정을 덧붙이고, 보상은 수입원 id로 가리킨다', () => {
    expect(out.events.map((e) => e.id)).toEqual([
      'kr-anniv-4-5-1',
      'kr-anniv-4-5-2',
      'kr-story-2026-12',
      'kr-legend-45',
      'kr-takion-14',
      'kr-anniv-4-5-3',
    ]);
    for (const e of out.events) {
      expect(e.sources[0]!.url).toMatch(/^https:\/\/www\.inven\.co\.kr\//);
      for (const id of e.incomeIds) expect(item(id)).toBeDefined();
    }
  });

  it('공지 일정이 가리키는 수입원은 일정에 한 번만 나온다', () => {
    const events = readJson(
      path.join(__dirname, '../../../packages/data/generated/future/events.json'),
    ) as FutureEventsFile;
    for (const e of out.events.filter((x) => x.durationDays !== null))
      for (const id of e.incomeIds)
        expect(events.items.filter((x) => x.incomeIds.includes(id)).map((x) => x.id)).toEqual([
          e.id,
        ]);
  });

  it('없는 id를 가리키면 빌드를 멈춘다', () => {
    const bad = KrNoticesFile.parse({
      schemaVersion: 1,
      notices: [
        {
          ...notices.notices[0]!,
          income: [{ id: 'nope', krDate: '2026-12-13' }],
          banners: [],
          events: [],
        },
      ],
    });
    expect(() => applyKrNotices(income, banners, bad)).toThrow(/nope/);
  });
});
