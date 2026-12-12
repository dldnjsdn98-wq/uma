import { describe, expect, it } from 'vitest';
import { isListed, releaseStatus, RELEASE_GRACE_DAYS } from './index.ts';

const today = '2026-12-11';
const d = (krDate: string | null, krEstimated: string | null) => ({ krDate, krEstimated });

describe('releaseStatus', () => {
  it('krDate가 있으면 출시·예정', () => {
    expect(releaseStatus(d('2026-12-11', null), today)).toBe('released');
    expect(releaseStatus(d('2025-07-10', '2026-01-01'), today)).toBe('released');
    expect(releaseStatus(d('2026-12-12', null), today)).toBe('scheduled');
  });

  it('예상일만 있으면 7일 지난 뒤부터 출시(추정)', () => {
    expect(RELEASE_GRACE_DAYS).toBe(7);
    expect(releaseStatus(d(null, '2026-11-10'), today)).toBe('released-estimated'); // 라인 크라프트 110902
    expect(releaseStatus(d(null, '2026-12-04'), today)).toBe('released-estimated'); // 딱 7일
    expect(releaseStatus(d(null, '2026-12-05'), today)).toBe('estimated'); // 6일
    expect(releaseStatus(d(null, '2026-12-20'), today)).toBe('estimated'); // 미래
  });

  it('월·해 경계도 날짜로 센다', () => {
    expect(releaseStatus(d(null, '2026-12-25'), '2027-01-01')).toBe('released-estimated');
    expect(releaseStatus(d(null, '2026-02-26'), '2026-03-04')).toBe('estimated'); // 6일(2월 28일까지)
  });

  it('날짜가 없으면 unknown', () => {
    expect(releaseStatus(d(null, null), today)).toBe('unknown');
  });
});

describe('isListed', () => {
  const hidden = { includeUpcoming: false, today };
  it('미출시 포함이 꺼져 있으면 출시·출시(추정)만', () => {
    expect(isListed(d('2025-01-01', null), hidden)).toBe(true);
    expect(isListed(d(null, '2026-11-10'), hidden)).toBe(true);
    expect(isListed(d(null, '2026-12-08'), hidden)).toBe(false);
    expect(isListed(d('2027-01-01', null), hidden)).toBe(false);
    expect(isListed(d(null, null), hidden)).toBe(false);
  });
  it('보유한 항목은 상태와 관계없이 보인다', () => {
    expect(isListed(d(null, null), { ...hidden, owned: true })).toBe(true);
    expect(isListed(d('2027-01-01', null), { ...hidden, owned: true })).toBe(true);
  });
  it('미출시 포함이 켜져 있으면 모두', () => {
    expect(isListed(d(null, null), { includeUpcoming: true, today })).toBe(true);
  });
});
