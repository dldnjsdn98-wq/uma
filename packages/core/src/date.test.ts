import { describe, expect, it } from 'vitest';
import { kstDate, kstStamp, msUntilKstMidnight } from './date.ts';

describe('KST 날짜', () => {
  it('UTC 15시 이후는 KST 다음 날', () => {
    expect(kstDate(new Date('2026-12-10T14:59:59Z'))).toBe('2026-12-10');
    expect(kstDate(new Date('2026-12-10T15:00:00Z'))).toBe('2026-12-11');
  });
  it('자정까지 남은 시간', () => {
    expect(msUntilKstMidnight(new Date('2026-12-10T14:00:00Z'))).toBe(60 * 60 * 1000);
  });
  it('파일 이름용 스탬프는 KST', () => {
    expect(kstStamp(new Date('2026-12-10T06:30:00Z'))).toBe('20261210-1530');
  });
});

describe('isReleased', () => {
  it('오늘까지 출시면 참, 날짜가 없으면 미출시', async () => {
    const { isReleased } = await import('./date.ts');
    expect(isReleased('2026-12-10', '2026-12-10')).toBe(true);
    expect(isReleased('2026-12-11', '2026-12-10')).toBe(false);
    expect(isReleased(null, '2026-12-10')).toBe(false);
  });
});
