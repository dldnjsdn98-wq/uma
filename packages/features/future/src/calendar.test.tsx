// @vitest-environment jsdom
/** 일정 달력: 폰은 칸에 아이콘과 건수, 고른 날의 일정은 아래 목록. 데스크톱은 칸 안에 이름 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { FUTURE_EVENT_KINDS, type FutureEventKind } from '@uma/schema/data';
import { defaultDay, dayIcons, eventIcon, eventsOn, monthDays, moveDay } from './calendar-days.ts';
import { EventCalendar } from './EventCalendar.tsx';
import type { EventRow } from './event-rows.ts';

const row = (id: string, kind: FutureEventKind, date: string, end: string | null = null) =>
  ({
    e: { id, kind, name: `이름 ${id}`, dates: { krDate: date, krEstimated: null, jpDate: null } },
    date,
    end,
    estimated: false,
  }) as EventRow;
const rows = [
  row('a', 'gacha', '2026-12-26', '2026-12-28'),
  row('b', 'champions-meeting', '2026-12-27'),
  row('c', 'story-event', '2027-01-05'),
];

describe('달력 계산', () => {
  const days = monthDays('2027-02');

  it('한 달의 날짜와 그날 진행 중인 일정', () => {
    expect([days.length, days[0], days.at(-1)]).toEqual([28, '2027-02-01', '2027-02-28']);
    expect(eventsOn(rows, '2026-12-27').map((r) => r.e.id)).toEqual(['a', 'b']);
    expect(eventsOn(rows, '2026-12-29')).toEqual([]);
  });

  it('처음 고를 날: 오늘, 없으면 일정이 있는 첫 날, 그것도 없으면 1일', () => {
    const today = '2026-12-27';
    expect(defaultDay(monthDays('2026-12'), rows, today)).toBe(today);
    expect(defaultDay(monthDays('2027-01'), rows, today)).toBe('2027-01-05');
    expect(defaultDay(days, rows, today)).toBe('2027-02-01');
  });

  it('화살표·Home·End로 옮기고 달 밖으로 나가지 않는다', () => {
    const at = (key: string, day = '2027-02-10') => moveDay(days, day, key);
    expect([at('ArrowLeft'), at('ArrowRight')]).toEqual(['2027-02-09', '2027-02-11']);
    expect([at('ArrowUp'), at('ArrowDown')]).toEqual(['2027-02-03', '2027-02-17']);
    expect([at('Home'), at('End')]).toEqual(['2027-02-01', '2027-02-28']);
    expect(at('ArrowUp', '2027-02-03')).toBe('2027-02-03');
    expect(at('ArrowRight', '2027-02-28')).toBe('2027-02-28');
    expect(at('Enter')).toBeNull();
  });

  it('종류마다 아이콘이 있고, 한 칸에서는 묶음마다 하나다', () => {
    for (const k of FUTURE_EVENT_KINDS) expect(eventIcon(k)).toBeTruthy();
    expect(dayIcons([rows[1]!, rows[0]!, row('d', 'league-of-heroes', '2026-12-27')])).toEqual([
      eventIcon('gacha'),
      eventIcon('champions-meeting'),
    ]);
  });
});

describe('달력 화면', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  const show = (phone: boolean, month = '2026-12') => {
    vi.stubGlobal('matchMedia', () => ({
      matches: phone,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const onPick = vi.fn();
    const props = { rows, today: '2026-12-27', onMonth: () => {}, pastHidden: true, onPick };
    const view = render(<EventCalendar month={month} {...props} />);
    return {
      onPick,
      goto: (next: string) => view.rerender(<EventCalendar month={next} {...props} />),
    };
  };
  const list = () => within(screen.getByTestId('future-day-events'));
  const names = () =>
    list()
      .queryAllByRole('button')
      .map((b) => b.textContent);
  const day = (name: RegExp) => screen.getByRole('button', { name });

  it('폰: 오늘을 골라 두고, 날짜를 누르면 그날의 일정이 이름과 함께 나온다', () => {
    const { onPick } = show(true);
    expect(names()).toEqual(['픽업이름 a', '챔피언스 미팅, 종료일 미확인이름 b']);
    const today = day(/^12월 27일 일요일, 일정 2건$/);
    expect(today.getAttribute('aria-current')).toBe('date');
    expect(within(today).queryByText('이름 a')).toBeNull();
    fireEvent.click(day(/^12월 28일 월요일, 일정 1건$/));
    expect(names()).toEqual(['픽업이름 a']);
    fireEvent.click(list().getByRole('button'));
    expect(onPick).toHaveBeenCalledWith('a');
    fireEvent.click(day(/^12월 30일 수요일, 일정 0건$/));
    expect(names()).toEqual([]);
    expect(list().getByText('표시할 일정이 없어요')).toBeTruthy();
    // 끝난 일정을 뺀 지난 날에는 없다고 하지 않는다
    fireEvent.click(day(/^12월 1일/));
    expect(list().getByText('지난 일정은 숨겨져 있어요')).toBeTruthy();
    expect(list().queryByText('표시할 일정이 없어요')).toBeNull();
  });

  it('폰: 달을 넘기면 일정이 있는 첫 날을 고른다', () => {
    const { goto } = show(true);
    fireEvent.click(day(/^12월 1일/));
    goto('2027-01');
    expect(names()).toEqual(['스토리 이벤트, 종료일 미확인이름 c']);
  });

  it('폰: 화살표로 날을 옮기면 포커스와 목록이 따라가고, 탭 순서에는 고른 날만 있다', () => {
    show(true);
    const today = day(/^12월 27일/);
    today.focus();
    // 뒤로 가기(Alt+←) 같은 단축키는 막지 않는다
    expect(fireEvent.keyDown(today, { key: 'ArrowLeft', altKey: true })).toBe(true);
    expect(document.activeElement).toBe(today);
    fireEvent.keyDown(today, { key: 'ArrowRight' });
    const next = day(/^12월 28일/);
    expect(document.activeElement).toBe(next);
    expect(names()).toEqual(['픽업이름 a']);
    expect(screen.getAllByRole('gridcell', { selected: true })).toHaveLength(1);
    const stops = document.querySelectorAll('.future-days__day[tabindex="0"]');
    expect([...stops]).toEqual([next]);
  });

  it('데스크톱: 칸 안에 이름을 둔다', () => {
    const { onPick } = show(false);
    expect(screen.queryByTestId('future-day-events')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '이름 b' }));
    expect(onPick).toHaveBeenCalledWith('b');
  });
});
