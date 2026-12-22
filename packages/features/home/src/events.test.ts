import { describe, expect, it } from 'vitest';
import { ongoingUntil } from './events.ts';

describe('홈: 진행 중인 일정', () => {
  const event = { date: '2027-01-11', endDate: '2027-01-17' };
  it('시작한 다음 날부터 끝나는 날까지 종료일을 준다', () => {
    expect(ongoingUntil(event, '2027-01-10')).toBeNull();
    expect(ongoingUntil(event, '2027-01-11')).toBeNull(); // 시작일은 오늘 날짜로 보인다
    expect(ongoingUntil(event, '2027-01-12')).toBe('2027-01-17');
    expect(ongoingUntil(event, '2027-01-17')).toBe('2027-01-17');
    expect(ongoingUntil(event, '2027-01-18')).toBeNull();
  });
  it('종료일을 모르면 시작일만 보인다', () => {
    expect(ongoingUntil({ date: '2027-01-11' }, '2027-01-12')).toBeNull();
    expect(ongoingUntil({ date: '2027-01-11', endDate: null }, '2027-01-12')).toBeNull();
  });
});
