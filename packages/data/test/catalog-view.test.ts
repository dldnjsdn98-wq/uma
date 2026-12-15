import { describe, expect, it } from 'vitest';
import { releaseStatus } from '@uma/domain/kr-release';
import { createDataClient } from '../src/client';
import { readFromDirectory } from '../src/node';

describe('카탈로그 뷰모델(실데이터)', async () => {
  const data = createDataClient({ fetchJson: readFromDirectory() });
  const catalog = await data.catalog();

  it('숫자·문자 id 모두로 찾는다', () => {
    expect(catalog.card(100101)?.display.label).toBe('스페셜 위크 [스페셜 드리머]');
    expect(catalog.card('100101')?.release).toEqual({
      date: '2022-06-20',
      estimated: false,
      source: 'kr',
    });
    expect(catalog.support(30321)?.type).toBe('power');
    expect(catalog.character('1001')?.cardIds).toContain('100101');
  });

  it('한국어가 없으면 일본어로 표시하고 localized=false', () => {
    const jpOnly = catalog.cards.find((c) => c.name === null);
    expect(jpOnly).toBeDefined();
    expect(jpOnly!.display.localized).toBe(false);
    expect(jpOnly!.display.name).toBe(jpOnly!.nameJa);
  });

  it('미출시 포함 토글(KST 기준일)', () => {
    const today = '2026-12-10';
    const released = catalog.visibleCards({ includeUpcoming: false, today });
    const all = catalog.visibleCards({ includeUpcoming: true, today });
    expect(all.length).toBe(catalog.cards.length);
    expect(released.length).toBeLessThan(all.length);
    // 출시(krDate가 오늘 이전) 또는 출시 추정(krDate 없이 예상일이 7일 이상 지남)만 보인다
    expect(
      released.every((c) =>
        ['released', 'released-estimated'].includes(releaseStatus(c.dates, today)),
      ),
    ).toBe(true);
    expect(released.some((c) => c.dates.krDate !== null && c.dates.krDate > today)).toBe(false);
    // 한국 미출시 카드는 모델로 예상일을 받는다
    const upcoming = catalog.cards.find((c) => c.dates.krDate === null)!;
    expect(upcoming.release.estimated).toBe(true);
    expect(upcoming.release.date).toBe(upcoming.dates.krEstimated);
  });
});
