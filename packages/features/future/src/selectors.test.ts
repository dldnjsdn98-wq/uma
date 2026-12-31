import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompetitionsFile, FutureEvent, KrJpOffsetModel } from '@uma/schema/data';
import { todayKst } from '@uma/runtime';
import { futureData } from './data.ts';
import { eventEnd, type FutureData } from './model.ts';
import { futureEvents } from './selectors.ts';

vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-14T03:00:00Z') });
});
afterAll(() => void vi.useRealTimers());

const read = <T>(file: string): T =>
  JSON.parse(readFileSync(path.resolve(__dirname, '../../../data/generated', file), 'utf8')) as T;
const offset = read<KrJpOffsetModel>('kr-jp-offset.json');
const event = (id: string, krDate: string, durationDays: number | null): FutureEvent => ({
  id,
  kind: 'champions-meeting',
  name: id,
  nameJa: null,
  dates: { krDate, krEstimated: null, jpDate: null },
  durationDays,
  summary: null,
  course: null,
  incomeIds: [],
  sources: [],
});
const show = (...items: FutureEvent[]) => {
  futureData.value = {
    events: { schemaVersion: 1, meta: { sources: [] }, items },
    offset,
  } as unknown as FutureData;
};
const ids = () => futureEvents.upcoming.value.map((u) => u.event.id);

describe('futureEvents.upcoming(D30)', () => {
  beforeEach(() => expect(todayKst.value).toBe('2027-01-14'));

  it('진행 중인 일정을 종료일 당일까지 남긴다', () => {
    show(
      event('다음', '2027-02-11', 6),
      event('진행 중', '2027-01-11', 6),
      event('오늘 끝', '2027-01-08', 6),
      event('어제 끝', '2027-01-07', 6),
    );
    expect(ids()).toEqual(['오늘 끝', '진행 중', '다음']);
    expect(futureEvents.competitions.value.map((u) => u.event.id)).toEqual(ids());
    // 진행 중인지는 시작일과 종료일로 안다
    expect(futureEvents.upcoming.value[1]).toMatchObject({
      date: '2027-01-11',
      endDate: '2027-01-17',
    });
  });

  it('기간은 시작일과 종료일의 차이다: 11월 챔피언스 미팅 11-13 + 6일 = 11-19(실제 종료일)', () => {
    const { items } = read<CompetitionsFile>('competitions.json');
    const real = items.find((c) => c.id === 'cm39')!;
    expect(eventEnd(real.dates.krDate, event('cm39', real.dates.krDate!, 6))).toBe(real.endKr);
    expect(real.endKr).toBe('2026-11-19');
  });

  it('종료일을 모르면 시작일까지만 남긴다', () => {
    show(event('오늘 시작', '2027-01-14', null), event('어제 시작', '2027-01-13', null));
    expect(ids()).toEqual(['오늘 시작']);
    expect(futureEvents.upcoming.value[0]!.endDate).toBeNull();
  });
});
