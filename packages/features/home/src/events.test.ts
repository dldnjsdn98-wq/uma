import { describe, expect, it } from 'vitest';
import { eventLine, ongoingUntil } from './events.ts';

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

describe('일정 한 줄', () => {
  const today = '2026-12-30';
  const line = (date: string, endDate: string | null, estimated = false) =>
    eventLine({ date, endDate, estimated }, today);

  it('진행 중이면 끝나는 날을, 앞으로의 일정이면 시작하는 날을 말한다', () => {
    expect(line('2026-12-24', '2026-12-30')).toEqual({
      description: '진행 중',
      meta: '오늘까지',
      urgent: true,
    });
    expect(line('2026-12-24', '2026-12-31').meta).toBe('내일까지');
    expect(line('2026-12-29', '2027-01-08')).toEqual({
      description: '진행 중',
      meta: '1월 8일까지',
      urgent: false,
    });
    expect(line('2026-12-30', '2027-01-08')).toEqual({ meta: '오늘부터', urgent: false });
    expect(line('2026-12-31', null)).toEqual({ meta: '내일', urgent: false });
  });

  it('예상 날짜는 글자로 알린다', () => {
    expect(line('2027-01-11', null, true)).toEqual({
      description: '예상 날짜',
      meta: '1월 11일',
      urgent: false,
    });
    expect(line('2026-12-29', '2027-01-08', true).description).toBe('진행 중, 예상 날짜');
  });
});
